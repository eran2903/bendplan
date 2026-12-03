// Reference data is accepted here only, never by the candidate geometry engine.
export function compare(
  inventory,
  bends,
  manual,
  { lengthTolerance = 0.01, angleTolerance = 0.5 } = {},
) {
  if (
    !Number.isFinite(lengthTolerance) ||
    lengthTolerance < 0 ||
    !Number.isFinite(angleTolerance) ||
    angleTolerance < 0
  )
    throw Error("Tolerances must be finite and nonnegative");
  const counts = new Map(),
    refs = new Map();
  for (const p of inventory)
    counts.set(p.pipe, [...(counts.get(p.pipe) || []), p]);
  for (const p of manual) refs.set(p.pipe, (refs.get(p.pipe) || 0) + 1);
  const lengths = manual.map((r) => {
    const found = counts.get(r.pipe) || [];
    const identifiable =
      Boolean(r.pipe) &&
      !/^(PUP|HOT BEND|COLD BEND|PIPE)$/i.test(r.pipe) &&
      found.length === 1 &&
      refs.get(r.pipe) === 1;
    const p = identifiable ? found[0] : null;
    const delta =
      p?.length != null && r.length != null ? p.length - r.length : null;
    return {
      pipe: r.pipe || "(missing)",
      section: r.section,
      reference: r.length,
      computed: p?.length ?? null,
      delta,
      status:
        delta == null
          ? "unmatched"
          : Math.abs(delta) <= lengthTolerance + 1e-9
            ? "match"
            : "difference",
      source: r.source,
      inputSource: p?.source ?? null,
      reason:
        delta == null
          ? "Requires unique serial number and both lengths"
          : "Inventory reconciliation, not a bending calculation",
    };
  });
  const turns = [];
  for (const r of manual) {
    // Notes explicitly label the design IP. Do not assume all subsequent pipes belong to it.
    for (const m of r.notes.matchAll(
      /\b(IP[A-Z]*[- ]\d+)\s+(HBL|HBR)\s*(\d+(?:\.\d+)?)°/gi,
    )) {
      const normalize = (id) => id.toUpperCase().replace(/[- ]0*(\d+)$/, "-$1");
      const candidates = bends.filter(
        (p) => normalize(p.id) === normalize(m[1]),
      );
      const b = candidates.length === 1 ? candidates[0] : null;
      const id = b?.id ?? m[1].toUpperCase();
      const reference = Number(m[3]),
        delta = b ? b.angle - reference : null;
      turns.push({
        id,
        pipe: r.pipe,
        reference,
        referenceDirection: m[2].toUpperCase(),
        computed: b?.angle ?? null,
        direction: b?.direction ?? null,
        delta,
        status: !b
          ? "unmatched"
          : Math.abs(delta) <= angleTolerance + 1e-9 &&
              b.direction === m[2].toUpperCase()
            ? "match"
            : "difference",
        source: r.source,
        inputSource: b?.source ?? null,
        reason:
          "IP geometry versus explicit design-angle note; not an individual fabricated bend",
      });
    }
  }
  const unvalidated = manual
    .filter((r) => r.h != null || r.v != null)
    .map((r) => ({
      pipe: r.pipe || "(missing)",
      section: r.section,
      h: r.h,
      v: r.v,
      center: r.center,
      rotation: r.rotation,
      source: r.source,
      status: "blocked",
      reason:
        "Approved 3D profile, station mapping, bend radius/allowances, and rotation convention required. No independent pipe-level prediction.",
    }));
  const summarize = (rows) => ({
    total: rows.length,
    match: rows.filter((r) => r.status === "match").length,
    difference: rows.filter((r) => r.status === "difference").length,
    unmatched: rows.filter((r) => r.status === "unmatched").length,
  });
  return {
    lengths,
    turns,
    unvalidated,
    summary: {
      lengths: summarize(lengths),
      turns: summarize(turns),
      unvalidated: unvalidated.length,
      manualRows: manual.length,
    },
    tolerances: { lengthTolerance, angleTolerance },
    constructionReady: false,
  };
}
