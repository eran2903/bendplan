export function demo() {
  const pts = [
    ["IPE-01", 0, 0],
    ["IPE-02", 100, 0],
    ["IPE-03", 200, 20],
    ["IPE-04", 300, 20],
    ["IPE-05", 400, 60],
  ];
  const pipes = Array.from({ length: 12 }, (_, i) => ({
    id: String(i + 1),
    pipe: `J${1000 + i}`,
    section: `E${i + 1}`,
    length: 12 + i / 100,
    wall: 20,
    source: `synthetic-stringing.xlsx:Inventory!${i + 2}`,
  }));
  return [
    {
      name: "synthetic-ip.csv",
      role: "ip",
      rows: pts.map(([id, x, y], i) => ({
        id,
        x,
        y,
        z: null,
        source: `synthetic-ip.csv:row ${i + 1}`,
      })),
      issues: [],
    },
    {
      name: "synthetic-ground.csv",
      role: "ground",
      rows: Array.from({ length: 70 }, (_, i) => ({
        id: String(i),
        x: i * 6,
        y:
          i < 17
            ? 1
            : i < 34
              ? (i * 6 - 100) * 0.2
              : i < 50
                ? 21
                : 20 + (i * 6 - 300) * 0.4,
        z: 100 + Math.sin(i / 8) * 3,
        source: `synthetic-ground.csv:row ${i + 1}`,
      })),
      issues: [],
    },
    {
      name: "synthetic-stringing.xlsx",
      role: "stringing",
      rows: pipes,
      issues: [],
    },
    {
      name: "synthetic-bending.xlsx",
      role: "manual",
      rows: pipes.map((p, i) => ({
        ...p,
        length: i === 4 ? p.length - 0.5 : p.length,
        h: i === 2 ? 11.3 : null,
        v: i === 2 ? 3 : null,
        center: i === 2 ? 5 : null,
        rotation: null,
        notes: i === 2 ? "IPE-02 HBL11.3°" : "",
        source: `synthetic-bending.xlsx:Plan!${i + 2}`,
      })),
      issues: [],
    },
  ];
}
