import { test } from "node:test";
import assert from "node:assert/strict";
import { geometry, project, draftInventory, number } from "../engine.mjs";
import { parse } from "../imports.mjs";
import { compare } from "../compare.mjs";
const point = (id, x, y) => ({ id, x, y, source: id });
test("turn signs, distance, and reverse traversal are explicit", () => {
  const pts = [point("A", 0, 0), point("B", 3, 0), point("C", 3, 4)];
  const g = geometry(pts);
  assert.equal(g.route.at(-1).station, 7);
  assert.equal(g.bends[0].angle, 90);
  assert.equal(g.bends[0].direction, "HBL");
  assert.equal(geometry(pts.toReversed()).bends[0].direction, "HBR");
});
test("collinear vertices and zero length segments do not create false bends", () => {
  assert.equal(
    geometry([point("A", 0, 0), point("B", 1, 0), point("C", 2, 0)]).bends[0]
      .direction,
    "STRAIGHT",
  );
  assert.equal(
    geometry([point("A", 0, 0), point("B", 0, 0), point("C", 2, 0)]).bends
      .length,
    0,
  );
});
test("projection clamps endpoints and reports lateral distance", () => {
  const r = geometry([point("A", 0, 0), point("B", 10, 0)]).route;
  assert.deepEqual(project({ id: "X", x: 5, y: 3, z: 100, source: "s" }, r), {
    station: 5,
    offset: 3,
    z: 100,
    id: "X",
    source: "s",
  });
  assert.equal(project({ x: 20, y: 0 }, r).station, 10);
});
test("missing lengths propagate unknown distance instead of zero", () => {
  const r = draftInventory([{ length: 10 }, { length: null }, { length: 12 }]);
  assert.equal(r[0].end, 10);
  assert.equal(r[1].end, null);
  assert.equal(r[2].start, null);
  assert.equal(number("N/A"), null);
  assert.equal(number(""), null);
  assert.equal(number("0"), 0);
});
test("CSV preserves missing elevation, natural IP order, quoted IDs and rejects duplicate IPs", () => {
  const bytes = (s) => new TextEncoder().encode(s);
  const r = parse(
    "ip.csv",
    bytes("IPE-10,5,5,0\nIPE-2,1,1,N/A\nIPE-20,6,8,0\n"),
  );
  assert.equal(r.rows[0].id, "IPE-2");
  assert.equal(r.rows[0].z, null);
  assert.throws(() => parse("ip.csv", bytes("A,1,2\nA,3,4")), /unique/);
  assert.equal(
    parse("utility.csv", bytes('"a,b",1,2,N/A'), "utilities").rows[0].id,
    "a,b",
  );
});
test("comparison counts missing/duplicate identities as unmatched, never passing", () => {
  const manual = [
    { pipe: "J1", length: 10, notes: "" },
    { pipe: "PUP", length: 2, notes: "" },
    { pipe: "", length: null, notes: "" },
  ];
  const r = compare(
    [
      { pipe: "J1", length: 10 },
      { pipe: "PUP", length: 2 },
    ],
    [],
    manual,
  );
  assert.equal(r.summary.lengths.match, 1);
  assert.equal(r.summary.lengths.unmatched, 2);
  assert.equal(r.constructionReady, false);
  assert.equal(
    compare(
      [
        { pipe: "J1", length: 10 },
        { pipe: "J1", length: 10 },
      ],
      [],
      manual,
    ).summary.lengths.match,
    0,
  );
});
test("only explicit IP notes are compared; fabricated bends remain blocked", () => {
  const g = geometry([
    point("IPE-01", 0, 0),
    point("IPE-02", 10, 0),
    point("IPE-03", 10, 10),
  ]);
  const reference = [{ pipe: "J1", h: 45, v: 2, notes: "IPE-02 HBL90.0°" }];
  const r = compare([], g.bends, reference);
  assert.equal(r.turns[0].status, "match");
  assert.equal(r.unvalidated.length, 1);
  reference[0].h = 99;
  reference[0].notes = "IPE-02 HBR90.0°";
  assert.equal(compare([], g.bends, reference).turns[0].status, "difference");
  assert.equal(g.bends[0].angle, 90);
});
test("tolerance boundary and negative tolerance validation", () => {
  const r = compare(
    [{ pipe: "J1", length: 10.01 }],
    [],
    [{ pipe: "J1", length: 10, notes: "" }],
  );
  assert.equal(r.lengths[0].status, "match");
  assert.throws(
    () => compare([], [], [], { angleTolerance: -1 }),
    /nonnegative/,
  );
});

test("geometry transfers across translation, rotation, scale and different identifiers", () => {
  const points = [
    point("IPF-1", 0, 0),
    point("IPF-2", 80, 0),
    point("IPF-3", 140, 40),
  ];
  const original = geometry(points);
  const t = 0.7;
  const transformed = geometry(
    points.map((p) => ({
      ...p,
      x: 500000 + 3 * (p.x * Math.cos(t) - p.y * Math.sin(t)),
      y: 300000 + 3 * (p.x * Math.sin(t) + p.y * Math.cos(t)),
    })),
  );
  assert.ok(
    Math.abs(transformed.bends[0].angle - original.bends[0].angle) < 1e-8,
  );
  assert.equal(transformed.bends[0].direction, original.bends[0].direction);
  assert.ok(
    Math.abs(
      transformed.route.at(-1).station - 3 * original.route.at(-1).station,
    ) < 1e-7,
  );
});
test("a new route changes results without consulting a reference", () => {
  const points = [point("A", 0, 0), point("B", 100, 0), point("C", 200, 0)];
  assert.equal(geometry(points).bends[0].angle, 0);
  points[2].y = 100;
  assert.equal(geometry(points).bends[0].angle, 45);
});
test("new serial prefixes and IP sections compare without project-specific IDs", () => {
  const g = geometry([
    point("IPA-1", 0, 0),
    point("IPA-2", 10, 0),
    point("IPA-3", 10, 10),
  ]);
  const r = compare([{ pipe: "XYZ-777", length: 12 }], g.bends, [
    { pipe: "XYZ-777", length: 12, notes: "IPA-02 HBL90.0°" },
  ]);
  assert.equal(r.summary.lengths.match, 1);
  assert.equal(r.summary.turns.match, 1);
});
