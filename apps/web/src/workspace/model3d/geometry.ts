import type { ModelPart, Vector3 as V } from '@opsis/schema';

export type Triangle = [V, V, V];
export type Solid = { part: ModelPart; faces: Triangle[] };
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const subtract = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (v: V, n: number): V => [v[0] * n, v[1] * n, v[2] * n];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = ([a, b, c]: V, [x, y, z]: V): V => [
  b * z - c * y,
  c * x - a * z,
  a * y - b * x,
];
export const normal = ([a, b, c]: Triangle) => cross(subtract(b, a), subtract(c, a));
export const unit = (v: V): V => scale(v, 1 / (Math.hypot(...v) || 1));
export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export function rotate([x, y, z]: V, angles: V): V {
  const [a, b, c] = angles;
  const turn = (v: number, w: number, d: number): [number, number] => {
    const s = Math.sin(radians(d)),
      t = Math.cos(radians(d));
    return [v * t - w * s, v * s + w * t];
  };
  [y, z] = turn(y, z, a);
  [z, x] = turn(z, x, b);
  [x, y] = turn(x, y, c);
  return [x, y, z];
}
export function bounds(solids: Solid[]) {
  const low: V = [Infinity, Infinity, Infinity],
    high: V = [-Infinity, -Infinity, -Infinity];
  for (const solid of solids)
    for (const face of solid.faces)
      for (const v of face)
        for (const i of [0, 1, 2] as const) {
          low[i] = Math.min(low[i], v[i]);
          high[i] = Math.max(high[i], v[i]);
        }
  if (!Number.isFinite(low[0])) return { center: [0, 0, 0] as V, size: [0, 0, 0] as V };
  return { center: scale(add(low, high), 0.5), size: subtract(high, low) };
}
/** Outward winding supports lighting, signed volume and solid exports. */
export function primitive(part: ModelPart, bore?: V, segments?: number): Triangle[] {
  const [w, h, d] = scale(part.size, 0.5);
  const faces: Triangle[] = [];
  function point(x: number, y: number, z: number) {
    return add(part.position, rotate([x * w, y * h, z * d], part.rotation));
  }
  function quad(a: V, b: V, c: V, d: V) {
    faces.push([a, b, c], [a, c, d]);
  }
  if (part.mesh) {
    const points = part.mesh.vertices.map((v) => point(...v));
    return part.mesh.faces.map(([a, b, c]) => [points[a]!, points[b]!, points[c]!]);
  }
  if (part.profile) {
    const xs = part.profile.map(([x]) => x),
      ys = part.profile.map(([, y]) => y);
    function fraction(v: number, range: number[]) {
      const min = Math.min(...range);
      return (2 * (v - min)) / (Math.max(...range) - min) - 1;
    }
    const rim = (z: number) =>
      part.profile!.map(([x, y]) => point(fraction(x, xs), fraction(y, ys), z));
    const front = rim(1),
      back = rim(-1);
    for (let i = 0; i < front.length; i++) {
      const next = (i + 1) % front.length;
      quad(back[i]!, back[next]!, front[next]!, front[i]!);
      if (i > 0 && next !== 0)
        faces.push([front[0]!, front[i]!, front[next]!], [back[0]!, back[next]!, back[i]!]);
    }
  } else if (part.shape === 'sphere') {
    const longitude = segments ?? 24,
      latitude = longitude / 2;
    const at = (i: number, j: number) => {
      if (j === 0 || j === latitude) return point(0, j === 0 ? 1 : -1, 0);
      const u = ((i % longitude) * Math.PI) / latitude,
        t = (j * Math.PI) / latitude;
      return point(Math.sin(t) * Math.cos(u), Math.cos(t), Math.sin(t) * Math.sin(u));
    };
    for (let i = 0; i < longitude; i++)
      for (let j = 0; j < latitude; j++) {
        const a = at(i, j),
          b = at(i + 1, j),
          c = at(i + 1, j + 1),
          d = at(i, j + 1);
        if (j > 0) faces.push([a, b, c]);
        if (j < latitude - 1) faces.push([a, c, d]);
      }
  } else {
    const n = part.shape === 'box' ? 4 : (segments ?? 32);
    const rim = (i: number, y: number, inner = false) => {
      const angle = radians(((i % n) * 360) / n);
      return part.shape === 'box'
        ? point(i % 4 < 2 ? 1 : -1, y, i % 4 === 0 || i % 4 === 3 ? -1 : 1)
        : point(
            Math.cos(angle) * (inner && bore ? bore[0] / part.size[0] : 1),
            y,
            Math.sin(angle) * (inner && bore ? bore[2] / part.size[2] : 1),
          );
    };
    for (let i = 0; i < n; i++) {
      const a = rim(i, -1),
        b = rim(i, 1),
        c = rim(i + 1, 1),
        d = rim(i + 1, -1);
      quad(a, b, c, d);
      if (bore) {
        const ia = rim(i, -1, true),
          ib = rim(i, 1, true),
          ic = rim(i + 1, 1, true),
          id = rim(i + 1, -1, true);
        quad(ia, id, ic, ib);
        quad(ib, ic, c, b);
        quad(ia, a, d, id);
      } else faces.push([point(0, 1, 0), c, b], [point(0, -1, 0), a, d]);
    }
  }
  return faces;
}
export function mapFaces(faces: Triangle[], transform: (point: V) => V): Triangle[] {
  return faces.map(([a, b, c]) => [transform(a), transform(b), transform(c)]);
}
/** Separation affects the viewport only. Concentric parts fan out around the Y axis. */
export function explode(solids: Solid[], fraction: number): Solid[] {
  if (!fraction || solids.length < 2) return solids;
  const { center, size } = bounds(solids);
  const radius = Math.hypot(...size) * fraction * 0.45;
  return solids.map(({ part, faces }, index) => {
    const fromCenter = subtract(part.position, center);
    const angle = (index * 2 * Math.PI) / solids.length;
    const axis: V =
      Math.hypot(...fromCenter) < 1e-8 ? [Math.cos(angle), 0, Math.sin(angle)] : unit(fromCenter);
    const offset = scale(axis, radius);
    // Translate the display pivot along with its faces. The saved part stays at rest.
    return {
      part: { ...part, position: add(part.position, offset) },
      faces: mapFaces(faces, (point) => add(point, offset)),
    };
  });
}
