import { test } from "node:test";
import assert from "node:assert/strict";
import { utils, write } from "../vendor/xlsx.mjs";
import { parse } from "../imports.mjs";
import { serializeProject, restoreProject, csvCell } from "../project.mjs";
import { demo } from "../demo.mjs";
const bytes = (s) => new TextEncoder().encode(s);
function workbook(data) {
  const wb = utils.book_new();
  utils.book_append_sheet(wb, utils.aoa_to_sheet(data), "Plan");
  return write(wb, { type: "array", bookType: "xlsx" });
}
test("manual importer retains incomplete rows and weld-line notes", () => {
  const header = [
    "Int. Numb.",
    "CS",
    "WALL",
    "Diameter",
    "PIPE NUMBER",
    null,
    null,
    "PIPE LENGTH",
  ];
  const pipe = [
    "400B",
    "E1",
    20,
    914,
    "J1",
    null,
    null,
    12,
    0,
    6,
    "HBL",
    "11.0°",
    "SAG",
    "2°",
    null,
    null,
    "first note",
  ];
  const weld = Array(17).fill(null);
  weld[16] = "IPE-02 HBL11.0°";
  const incomplete = [
    "401B",
    "E2",
    20,
    914,
    null,
    null,
    null,
    null,
    null,
    5,
    null,
    null,
    "OVB",
    "4.0°",
  ];
  const r = parse(
    "bending.xlsx",
    workbook([header, pipe, weld, incomplete]),
    "manual",
  );
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].h, 11);
  assert.match(r.rows[0].notes, /IPE-02/);
  assert.equal(r.rows[1].pipe, "");
  assert.equal(r.rows[1].length, null);
  assert.equal(r.rows[1].v, 4);
  assert.equal(r.issues.length, 1);
});
test("template drift and wrong file roles are rejected", () => {
  assert.throws(
    () =>
      parse(
        "stringing.xlsx",
        workbook([
          ["PIPE NUMBER", "PIPE LENGTH"],
          ["J1", 12],
        ]),
        "stringing",
      ),
    /Template mismatch/,
  );
  assert.throws(
    () => parse("manual.csv", bytes("id,x,y\nA,1,2"), "manual"),
    /requires an XLSX/,
  );
  assert.throws(
    () => parse("ip.csv", bytes("A,1,2\nB,bad,3\nC,4,5")),
    /Invalid coordinate/,
  );
});
test("archive expansion limit rejects oversized central directory claims", () => {
  const raw = new ArrayBuffer(46),
    v = new DataView(raw);
  v.setUint32(0, 0x02014b50, true);
  v.setUint32(24, 60 * 1024 * 1024, true);
  assert.throws(() => parse("x.xlsx", raw, "manual"), /50 MB/);
});
test("project round trip preserves evidence and rejects invalid numeric inputs", () => {
  const sources = demo(),
    text = serializeProject(sources, {
      lengthTolerance: 0.02,
      angleTolerance: 0.4,
    });
  assert.deepEqual(restoreProject(text).sources, sources);
  assert.equal(restoreProject(text).settings.angleTolerance, 0.4);
  const invalid = JSON.parse(text);
  invalid.sources[0].rows[0].x = "NaN";
  assert.throws(
    () => restoreProject(JSON.stringify(invalid)),
    /Invalid coordinate/,
  );
  invalid.sources = sources;
  invalid.settings.angleTolerance = -1;
  assert.throws(() => restoreProject(JSON.stringify(invalid)), /tolerances/);
  assert.throws(() => restoreProject("{"), SyntaxError);
});
test("CSV output quotes fields and neutralizes formula injection", () => {
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell("=1+1"), '"\'=1+1"');
  assert.equal(csvCell("  @cmd"), '"\'  @cmd"');
  assert.equal(csvCell(-1.5), '"-1.5"');
});

test("source row numbers survive leading empty workbook rows", () => {
  const header = [
    "Int. Numb.",
    "CS",
    "WALL",
    "Diameter",
    "PIPE NUMBER",
    null,
    null,
    "PIPE LENGTH",
  ];
  const data = [
    [],
    [],
    [],
    [],
    [],
    header,
    ["500B", "A1", 20, 914, "ABC-1", null, null, 12],
  ];
  const r = parse("bending.xlsx", workbook(data), "manual");
  assert.equal(r.rows[0].row, 7);
  assert.equal(r.rows[0].source, "bending.xlsx:Plan!7");
});
