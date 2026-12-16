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
    m.cut.length !== 2 ||
    !m.cut.every(inside) ||
    distance(...m.cut) < 1e-8
  )
    throw Error("Select two distinct section endpoints.");
  for (const l of m.layers) {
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
// Intersect the cut with triangle edges so the section follows every slope break.
function sectionSamples(m, mesh) {
  const [[x, y], [x2, y2]] = m.cut,
    dx = x2 - x,
    dy = y2 - y;
  const samples = [
    { t: 0, z: interpolate(mesh, x, y) },
    { t: 1, z: interpolate(mesh, x2, y2) },
  ];
  for (const triangle of mesh)
    triangle.forEach((a, i) => {
      const b = triangle[(i + 1) % 3],
        ex = b.x - a.x,
        ey = b.y - a.y;
      const det = dx * ey - dy * ex;
      if (!det) return;
      const t = ((a.x - x) * ey - (a.y - y) * ex) / det;
      const u = ((a.x - x) * dy - (a.y - y) * dx) / det;
      if (t > 0 && t < 1 && u >= -1e-9 && u <= 1 + 1e-9) samples.push({ t, z: mix(a.z, b.z, u) });
    });
  return samples.sort((a, b) => a.t - b.t);
}
