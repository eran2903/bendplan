import { roles } from "./imports.mjs";
export function serializeProject(sources, settings) {
  return JSON.stringify(
    {
      format: "bendplan-project",
      version: 1,
      savedAt: new Date().toISOString(),
      sources,
      settings,
    },
    null,
    2,
  );
}
export function restoreProject(text) {
  if (text.length > 30 * 1024 * 1024) throw Error("Project exceeds 30 MB");
  const p = JSON.parse(text);
  if (
    p.format !== "bendplan-project" ||
    p.version !== 1 ||
    !Array.isArray(p.sources) ||
    p.sources.length > 40
  )
    throw Error("Unsupported project file");
  let count = 0;
  for (const s of p.sources) {
    if (
      !roles.includes(s.role) ||
      typeof s.name !== "string" ||
      s.name.length > 250 ||
      !Array.isArray(s.rows) ||
      !Array.isArray(s.issues)
    )
      throw Error("Invalid source record");
    count += s.rows.length;
    if (count > 100000) throw Error("Too many project records");
    for (const issue of s.issues)
      if (
        typeof issue.message !== "string" ||
        !["error", "review", "blocked"].includes(issue.level)
      )
        throw Error("Invalid project issue");
    for (const row of s.rows) {
      if (!row || typeof row !== "object" || typeof row.source !== "string")
        throw Error("Missing record provenance");
      if (["ip", "ground", "utilities", "sections"].includes(s.role)) {
        if (
          typeof row.id !== "string" ||
          !Number.isFinite(row.x) ||
          !Number.isFinite(row.y) ||
          (row.z != null && !Number.isFinite(row.z))
        )
          throw Error("Invalid coordinate record");
      } else if (["manual", "stringing"].includes(s.role)) {
        if (typeof row.pipe !== "string" || typeof row.section !== "string")
          throw Error("Invalid pipe record");
        for (const key of [
          "length",
          "wall",
          "h",
          "v",
          "center",
          "rotation",
          "total",
        ])
          if (row[key] != null && !Number.isFinite(row[key]))
            throw Error("Invalid number: " + key);
        if (s.role === "manual" && typeof row.notes !== "string")
          throw Error("Invalid manual reference notes");
      } else if (!Array.isArray(row.values))
        throw Error("Invalid supporting workbook row");
    }
  }
  const { lengthTolerance = 0.01, angleTolerance = 0.5 } = p.settings ?? {};
  if (
    !Number.isFinite(lengthTolerance) ||
    lengthTolerance < 0 ||
    !Number.isFinite(angleTolerance) ||
    angleTolerance < 0
  )
    throw Error("Invalid project tolerances");
  return { sources: p.sources, settings: { lengthTolerance, angleTolerance } };
}
export function csvCell(value) {
  let s = String(value ?? "");
  if (/^[\s]*[=+@-]/.test(s) && !/^[-+]?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
