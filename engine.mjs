// This module never receives the manual workbook. Geometry is calculated from IPs only.
export const number = (v) => {
  if (v == null || String(v).trim() === "") return null;
  const n = Number(String(v).trim().replace(/°$/, ""));
  return Number.isFinite(n) ? n : null;
};
export function natural(a, b) {
  return a.localeCompare(b, "en", { numeric: true });
}
export function geometry(points) {
  let station = 0;
  const route = points.map((p, i) => {
    if (i) station += Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y);
    return { ...p, station };
  });
  const bends = [];
  for (let i = 1; i < route.length - 1; i++) {
    const a = route[i - 1],
      b = route[i],
      c = route[i + 1];
    const u = [b.x - a.x, b.y - a.y],
      v = [c.x - b.x, c.y - b.y];
    if (Math.hypot(...u) < 1e-8 || Math.hypot(...v) < 1e-8) continue;
    const angle =
      (Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]) * 180) /
      Math.PI;
    bends.push({
      ...b,
      angle: Math.abs(angle),
      direction:
        Math.abs(angle) < 1e-8 ? "STRAIGHT" : angle > 0 ? "HBL" : "HBR",
      source: [a.source, b.source, c.source].join(" → "),
      status: "Geometry only",
      vertical: null,
      rotation: null,
      pipe: null,
    });
  }
  return { route, bends };
}
// Closest point on the horizontal polyline, used only to visualize survey samples.
export function project(p, route) {
  let best = null;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i],
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = dx * dx + dy * dy;
    if (!d) continue;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / d),
    );
    const offset = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    if (!best || offset < best.offset)
      best = {
        station: a.station + t * Math.sqrt(d),
        offset,
        z: p.z,
        id: p.id,
        source: p.source,
      };
  }
  return best;
}
export function draftInventory(pipes) {
  let distance = 0,
    known = true;
  return pipes.map((p) => {
    const start = known ? distance : null;
    if (p.length == null || p.length <= 0) known = false;
    if (known) distance += p.length;
    return {
      ...p,
      start,
      end: known ? distance : null,
      status: "Inventory only; tie-ins and cuts not applied",
    };
  });
}
