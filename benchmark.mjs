import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve, join } from "node:path";
import { parse, detect } from "./imports.mjs";
import { geometry } from "./engine.mjs";
import { compare } from "./compare.mjs";
const [dir, out] = process.argv.slice(2);
if (!dir || !out)
  throw Error(
    "Usage: node benchmark.mjs <attachments-directory> <private-report.json>",
  );
function walk(d) {
  return readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)],
  );
}
const sources = walk(resolve(dir))
  .filter((p) => /\.(xlsx|csv|dwg)$/i.test(p))
  .map((p) =>
    parse(p.split("/").at(-1), readFileSync(p), detect(p.split("/").at(-1))),
  );
const rows = (role) =>
  sources.filter((s) => s.role === role).flatMap((s) => s.rows);
const candidate = geometry(rows("ip"));
const result = compare(rows("stringing"), candidate.bends, rows("manual"));
result.sources = sources.map(({ name, role, rows, issues }) => ({
  name,
  role,
  records: rows.length,
  issues,
}));
result.method =
  "Independent IP geometry and source-inventory reconciliation. Manual pipe-level bend predictions are unavailable, not passed. No reference fitting.";
writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result.summary, null, 2));
console.log(
  "Length differences:",
  JSON.stringify(result.lengths.filter((r) => r.status === "difference")),
);
console.log(
  "IP-note differences:",
  JSON.stringify(result.turns.filter((r) => r.status === "difference")),
);
