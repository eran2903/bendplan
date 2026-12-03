import { read, utils } from "./vendor/xlsx.mjs";
import { number, natural } from "./engine.mjs";
export const roles = [
  "ip",
  "ground",
  "utilities",
  "sections",
  "stringing",
  "manual",
  "sounding",
  "borings",
  "drawing",
];
export function detect(name) {
  const n = name.toLowerCase();
  if (n.endsWith(".dwg")) return "drawing";
  if (n.includes("bending")) return "manual";
  if (n.includes("stringing")) return "stringing";
  if (n.includes("sounding")) return "sounding";
  if (n.includes("boring")) return "borings";
  if (n.includes("cross section")) return "sections";
  if (n.includes("tashtiot")) return "utilities";
  if (n.includes("surveyor") || n.includes("ground")) return "ground";
  if (/[-_ ]ip\./.test(n) || n === "ip.csv") return "ip";
  return null;
}
export function parse(name, bytes, role = detect(name)) {
  if (!roles.includes(role)) throw Error("Choose a file role for " + name);
  if (bytes.byteLength > 15 * 1024 * 1024)
    throw Error("Maximum file size is 15 MB");
  const issues = [],
    rows = [];
  if (role === "drawing")
    return {
      name,
      role,
      rows,
      issues: [
        {
          level: "blocked",
          message:
            "DWG retained as a source reference only. Export approved geometry to CSV; drawing contents have not been read.",
        },
      ],
    };
  if (name.toLowerCase().endsWith(".csv")) {
    if (!["ip", "ground", "utilities", "sections"].includes(role))
      throw Error("This role requires an XLSX workbook");
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const wb = read(text, { type: "string", raw: true, sheetRows: 50001 });
    const bounds = utils.decode_range(
      wb.Sheets[wb.SheetNames[0]]["!fullref"] ||
        wb.Sheets[wb.SheetNames[0]]["!ref"] ||
        "A1",
    );
    if (bounds.e.r >= 50000 || bounds.e.c >= 20)
      throw Error("CSV exceeds 50,000 rows or 20 columns");
    const data = utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
      header: 1,
      defval: null,
      blankrows: true,
    });
    for (let i = 0; i < data.length; i++) {
      const r = data[i];
      if (r.every((v) => v == null || v === "")) continue;
      if (i === 0 && /^(id|point|name)$/i.test(String(r[0]))) continue;
      const x = number(r[1]),
        y = number(r[2]),
        z = number(r[3]);
      if (!r[0] || x == null || y == null) {
        issues.push({
          level: "error",
          message: `Row ${i + 1}: missing ID or invalid X/Y; excluded.`,
        });
        continue;
      }
      rows.push({
        id: String(r[0]).trim(),
        x,
        y,
        z,
        source: `${name}:row ${i + 1}`,
      });
    }
    const ids = new Set();
    let duplicates = 0;
    for (const r of rows) {
      if (ids.has(r.id)) duplicates++;
      ids.add(r.id);
    }
    if (duplicates)
      issues.push({
        level: role === "ip" ? "error" : "review",
        message: `${duplicates} repeated point IDs. Records preserved; IDs alone are not unique.`,
      });
    if (role === "ip") {
      if (rows.length > 5000) throw Error("Maximum 5,000 IP points");
      if (duplicates) throw Error("IP IDs must be unique");
      if (issues.some((i) => i.level === "error"))
        throw Error(
          "Invalid coordinate rows in IP file; repair them before calculating geometry",
        );
      if (rows.length < 3) throw Error("At least three valid IPs are needed");
      rows.sort((a, b) => natural(a.id, b.id));
      for (let i = 1; i < rows.length; i++)
        if (rows[i].x === rows[i - 1].x && rows[i].y === rows[i - 1].y)
          throw Error("Consecutive IPs have identical coordinates");
    }
    if (role === "utilities")
      issues.push({
        level: "review",
        message: `${rows.filter((r) => r.z == null).length} utility elevations missing. Clearances cannot be certified.`,
      });
    return { name, role, rows, issues };
  }
  if (!name.toLowerCase().endsWith(".xlsx"))
    throw Error("Use XLSX, CSV, or DWG source references");
  if (!["manual", "stringing", "sounding", "borings"].includes(role))
    throw Error("Coordinate roles require a CSV file");
  // Bound decompression before parsing XLSX (ZIP), including central directory sizes.
  const view = new DataView(
    bytes.buffer ?? bytes,
    bytes.byteOffset ?? 0,
    bytes.byteLength,
  );
  let expanded = 0;
  for (let offset = 0; offset + 46 <= view.byteLength; offset++)
    if (view.getUint32(offset, true) === 0x02014b50) {
      const size = view.getUint32(offset + 24, true);
      if (size === 0xffffffff) throw Error("ZIP64 workbooks are not supported");
      expanded += size;
      if (expanded > 50 * 1024 * 1024)
        throw Error("Workbook expands beyond the 50 MB safety limit");
      offset +=
        45 +
        view.getUint16(offset + 28, true) +
        view.getUint16(offset + 30, true) +
        view.getUint16(offset + 32, true);
    }
  const wb = read(bytes, { type: "array", cellDates: false, sheetRows: 25001 });
  if (wb.SheetNames.length > 60) throw Error("Maximum 60 sheets per workbook");
  for (const sheet of wb.SheetNames) {
    const range = utils.decode_range(
      wb.Sheets[sheet]["!fullref"] || wb.Sheets[sheet]["!ref"] || "A1",
    );
    if (range.e.r >= 25000 || range.e.c >= 200)
      throw Error("Sheet exceeds 25,000 rows or 200 columns: " + sheet);
    const data = utils.sheet_to_json(wb.Sheets[sheet], {
      header: 1,
      defval: null,
      blankrows: true,
      range: 0,
    });
    if (role === "manual" || role === "stringing") {
      const header = data.find(
        (r) =>
          /PIPE NUMBER/i.test(String(r[4])) &&
          /PIPE LENGTH/i.test(String(r[7])),
      );
      if (!header)
        throw Error(
          "Template mismatch in " +
            sheet +
            ": expected PIPE NUMBER in column E and PIPE LENGTH in H",
        );
      for (let i = 0; i < data.length; i++) {
        const r = data[i];
        // Include incomplete manual rows; do not silently omit missing pipe IDs/lengths.
        const manual = role === "manual";
        if (
          manual
            ? !/^\d+[A-Z]?$/i.test(String(r[0] ?? ""))
            : !r[4] || /PIPE NUMBER/i.test(String(r[4]))
        )
          continue;
        const pipe = String(r[4] ?? "").trim();
        const notes = [r[16], manual ? data[i + 1]?.[16] : null]
          .filter(Boolean)
          .join(" | ");
        rows.push({
          id: String(r[0] ?? ""),
          section: String(r[1] ?? ""),
          pipe,
          length: number(r[7]),
          wall: number(r[2]),
          source: `${name}:${sheet}!${i + 1}`,
          sheet,
          row: i + 1,
          ...(manual
            ? {
                center: number(r[9]),
                hDir: String(r[10] ?? "").trim(),
                h: number(r[11]),
                vDir: String(r[12] ?? "").trim(),
                v: number(r[13]),
                total: number(r[14]),
                rotation: number(r[15]),
                notes,
                progress: number(data[i + 1]?.[8]),
              }
            : {}),
        });
      }
    } else {
      for (let i = 0; i < data.length; i++)
        if (data[i].some((v) => v != null))
          rows.push({
            sheet,
            row: i + 1,
            values: data[i],
            source: `${name}:${sheet}!${i + 1}`,
          });
    }
  }
  if (["manual", "stringing"].includes(role)) {
    const missing = rows.filter(
      (r) => !r.pipe || r.length == null || r.length <= 0,
    ).length;
    if (missing)
      issues.push({
        level: "review",
        message: `${missing} pipe rows have missing IDs or invalid/missing lengths; kept for review.`,
      });
  } else
    issues.push({
      level: "review",
      message:
        "Workbook indexed for source inspection; engineering requirements are not automatically extracted or applied.",
    });
  return { name, role, rows, issues };
}
