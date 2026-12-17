// All contacts share a horizontal triangulation. Each column holds one Z per surface.
// Positive thickness at every node implies positive thickness throughout each triangle.
const units = { m: 1, km: 1000, ft: 0.3048, mi: 1609.344 };
const colors = ["#ebcc8e", "#a1cfc8", "#d69273", "#83b8d6", "#98a2ae", "#d7b990"];
function createTerrain(name, length, width, unit, top, base) {
  const points = [
    [0, 0],
    [length, 0],
    [length, width],
    [0, width],
    [0, width / 2],
    [length, width / 2],
  ].map(([x, y], i) => ({ x, y, name: "P" + (i + 1), z: [top, base] }));
  return {
    version: 1,
    id: crypto.randomUUID(),
    name,
    length,
    width,
    unit,
    points,
    layers: [{ name: "Layer 1", color: colors[0], kh: null, kv: null }],
    cut: [
      [0, width / 2],
      [length, width / 2],
    ],
  };
}
function example() {
  const model = createTerrain("Willow Creek Basin", 1200, 600, "m", 120, 0);
  model.layers = [
    "Sandy topsoil",
    "Alluvial sand",
    "Clay aquitard",
    "Gravel aquifer",
    "Bedrock",
  ].map((name, i) => ({
    name,
    color: colors[i],
    kh: [0.8, 12, 0.003, 48, 0.02][i],
    kv: [0.3, 3, 0.0003, 9, 0.002][i],
  }));
  model.points = [];
  for (let y of [300, 0, 600]) {
    for (let i = 0; i <= 12; i++) {
      const x = i * 100,
        t = i * 0.53 + y / 700;
      const z = [
        136 + 9 * Math.sin(t) + 4 * Math.cos(2.6 * t),
        114 + 8 * Math.sin(t - 0.2) + 4 * Math.cos(2.4 * t),
        77 + 14 * Math.sin(t + 0.2) + 6 * Math.cos(1.8 * t),
        62 + 11 * Math.sin(t + 0.2) + 5 * Math.cos(1.8 * t),
        22 + 10 * Math.sin(t - 0.8) + 3 * Math.cos(t * 2),
        0,
      ];
      model.points.push({ name: "P" + (model.points.length + 1), x, y, z: z.map(Math.round) });
    }
  }
  return model;
}
function checkStructure(m) {
  const positive = (n) => Number.isFinite(n) && n > 0;
  const name = (s) => typeof s === "string" && s.trim();
  const inside = ([x, y]) =>
    Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= m.length && y >= 0 && y <= m.width;
  if (
    m.version !== 1 ||
    !name(m.name) ||
    !Object.hasOwn(units, m.unit) ||
    !positive(m.width) ||
    !positive(m.length) ||
    !Array.isArray(m.layers) ||
    !m.layers.length ||
    !Array.isArray(m.points)
  )
    throw Error("Invalid VACE project or unsupported version.");
  if (
    !Array.isArray(m.cut) ||
    m.cut.length < 2 ||
    !m.cut.every(inside) ||
    m.cut.some((p, i) => i && distance(p, m.cut[i - 1]) < 1e-8)
  )
    throw Error("Choose at least two distinct section points.");
  for (const l of m.layers) {
    if (
      l.outline &&
      (!Array.isArray(l.outline) || !l.outline.every(inside) || !validOutline(l.outline))
    )
      throw Error("Use a simple layer outline with at least three corners and no crossing edges.");
    if (
      !name(l.name) ||
      !/^#[a-f0-9]{6}$/i.test(l.color) ||
      ![l.kh, l.kv].every((k) => k === null || positive(k))
    )
      throw Error("Check layer name, color and positive conductivities.");
  }
  const seen = new Set();
  for (const p of m.points) {
    if (
      !name(p.name) ||
      !inside([p.x, p.y]) ||
      !Array.isArray(p.z) ||
      p.z.length !== m.layers.length + 1 ||
      !p.z.every(Number.isFinite)
    )
      throw Error("Enter a point name and valid coordinates inside the footprint.");
    const key = [p.x, p.y].join();
    if (seen.has(key)) throw Error("Two control points share the same X and Y.");
    seen.add(key);
  }
  for (const x of [0, m.length])
    for (const y of [0, m.width])
      if (!seen.has([x, y].join())) throw Error("The four footprint corners must remain in place.");
}
function issues(m) {
  const warnings = [];
  m.layers.forEach((l, i) => {
    if (!l.kh || !l.kv) warnings.push(l.name + " needs horizontal and vertical conductivity.");
    const crossed = m.points.filter((p) => p.z[i] <= p.z[i + 1]);
    if (crossed.length)
      warnings.push(
        l.name +
          " has zero or negative thickness at " +
          crossed.map((p) => p.name).join(", ") +
          ".",
      );
  });
  return warnings;
}
function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
function mix(a, b, t) {
  return a.map((v, i) => v + t * (b[i] - v));
}
function triangulate(m) {
  const ids = Delaunator.from(
    m.points,
    (p) => p.x,
    (p) => p.y,
  ).triangles;
  const triangles = [];
  for (let i = 0; i < ids.length; i += 3)
    triangles.push([m.points[ids[i]], m.points[ids[i + 1]], m.points[ids[i + 2]]]);
  return triangles;
}
function interpolate(mesh, x, y) {
  for (const [a, b, c] of mesh) {
    const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
    const u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / det;
    const v = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / det;
    if (Math.min(u, v, 1 - u - v) >= -1e-8)
      return a.z.map((z, i) => z * u + b.z[i] * v + c.z[i] * (1 - u - v));
  }
}
function footprint(m, layer) {
  return (
    layer.outline ?? [
      [0, 0],
      [m.length, 0],
      [m.length, m.width],
      [0, m.width],
    ]
  );
}
function lineLength(points) {
  return points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0);
}
function along(points, d) {
  for (let i = 1; i < points.length; i++) {
    const length = distance(points[i - 1], points[i]);
    if (d <= length) return mix(points[i - 1], points[i], d / length);
    d -= length;
  }
  return points.at(-1);
}
function projection(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
  return Math.min(1, Math.max(0, t));
}
function onSegment(p, a, b) {
  return distance(p, mix(a, b, projection(p, a, b))) <= 1e-10 * Math.max(distance(a, b), 1);
}
function contains(layer, p) {
  const ring = layer.outline;
  if (!ring) return true;
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i],
      b = ring[(i + 1) % ring.length];
    if (onSegment(p, a, b)) return true;
    if (
      a[1] > p[1] !== b[1] > p[1] &&
      p[0] < a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1])
    )
      inside = !inside;
  }
  return inside;
}
// Return distances as fractions of the first segment, including collinear overlap ends.
function crossings(a, b, c, d) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    ex = d[0] - c[0],
    ey = d[1] - c[1];
  const det = dx * ey - dy * ex;
  if (!det) return [c, d].filter((p) => onSegment(p, a, b)).map((p) => projection(p, a, b));
  const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / det;
  const u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t] : [];
}
function validOutline(ring) {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    const a = ring[i],
      b = ring[(i + 1) % n],
      c = ring[(i + 2) % n];
    if (distance(a, b) < 1e-8 || onSegment(c, a, b) || onSegment(a, b, c)) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const d = ring[j],
        e = ring[(j + 1) % n];
      if (crossings(a, b, d, e).length || onSegment(a, d, e)) return false;
    }
  }
  return true;
}
// Split at triangle edges, section bends and footprint edges. Group contiguous
// intervals per layer so a concave outline can produce several separate pieces.
function sectionPieces(m, mesh) {
  const pieces = m.layers.map(() => []);
  let start = 0;
  for (let i = 1; i < m.cut.length; i++) {
    const a = m.cut[i - 1],
      b = m.cut[i],
      length = distance(a, b);
    const breaks = new Set([0, 1]);
    function split(ring) {
      ring.forEach((p, j) =>
        crossings(a, b, p, ring[(j + 1) % ring.length]).forEach((t) => breaks.add(t)),
      );
    }
    for (const tri of mesh) split(tri.map((p) => [p.x, p.y]));
    for (const layer of m.layers) if (layer.outline) split(layer.outline);
    const samples = Array.from(breaks)
      .sort((x, y) => x - y)
      .map((t) => ({ d: start + length * t, t, z: interpolate(mesh, ...mix(a, b, t)) }));
    for (let j = 1; j < samples.length; j++) {
      const left = samples[j - 1],
        right = samples[j];
      const midpoint = mix(a, b, (left.t + right.t) / 2);
      m.layers.forEach((layer, k) => {
        if (!contains(layer, midpoint)) return;
        const last = pieces[k].at(-1);
        if (last && last.at(-1).d === left.d) last.push(right);
        else pieces[k].push([left, right]);
      });
    }
    start += length;
  }
  return pieces;
}
