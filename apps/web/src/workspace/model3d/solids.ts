import { resolvedSize, type ModelPart, type Vector3 } from '@opsis/schema';
import {
  add,
  dot,
  normal,
  primitive,
  scale,
  subtract,
  unit,
  type Solid,
  type Triangle,
} from './geometry';

const epsilon = 1e-8;
type Plane = { n: Vector3; d: number };
function planes(faces: Triangle[]) {
  const planes: Plane[] = [];
  for (const face of faces) {
    const n = unit(normal(face)),
      d = dot(n, face[0]);
    if (!planes.some((p) => Math.abs(p.d - d) < epsilon && Math.hypot(...subtract(p.n, n)) < 1e-10))
      planes.push({ n, d });
  }
  return planes;
}
function triangulate(points: Vector3[], out: Triangle[], reverse = false) {
  for (let i = 2; i < points.length; i++) {
    const triangle: Triangle = [points[0]!, points[i - 1]!, points[i]!];
    if (Math.hypot(...normal(triangle)) > 1e-10)
      out.push(reverse ? [triangle[2], triangle[1], triangle[0]] : triangle);
  }
}
/** Clip a convex polygon by each outward half-space. Outside pieces are
 * disjoint because only the inside remainder continues to the next plane. */
function clip(faces: Triangle[], boundary: Plane[], mode: 'outside' | 'inside' | 'wall' | 'cap') {
  const result: Triangle[] = [];
  for (const triangle of faces) {
    let points: Vector3[] = triangle;
    for (const { n, d } of boundary) {
      if (points.length < 3) break;
      const distances = points.map((p) => dot(n, p) - d);
      const low = Math.min(...distances),
        high = Math.max(...distances);
      if (low >= -epsilon && high <= epsilon) {
        // Only the base owns coincident faces. Opposing faces only touch.
        if (mode === 'wall' || mode === 'cap' || dot(normal(triangle), n) < 0) {
          if (mode === 'outside') triangulate(points, result);
          points = [];
          break;
        }
        continue;
      }
      if (high <= epsilon) continue;
      if (low >= -epsilon) {
        if (mode === 'outside') triangulate(points, result);
        points = [];
        break;
      }
      const inside: Vector3[] = [],
        outside: Vector3[] = [];
      for (let i = 0; i < points.length; i++) {
        const j = (i + 1) % points.length,
          a = points[i]!,
          b = points[j]!,
          u = distances[i]!,
          v = distances[j]!;
        if (u <= epsilon) inside.push(a);
        if (u >= -epsilon) outside.push(a);
        if ((u > epsilon && v < -epsilon) || (u < -epsilon && v > epsilon)) {
          const cut = add(a, scale(subtract(b, a), u / (u - v)));
          inside.push(cut);
          outside.push(cut);
        }
      }
      if (mode === 'outside') triangulate(outside, result);
      points = inside;
    }
    if (mode !== 'outside') triangulate(points, result, mode === 'wall');
  }
  return result;
}

export function buildSolids(parts: ModelPart[]): Solid[] {
  const tools = new Set(parts.map((p) => p.operation?.tool));
  const geometry = new Map(
    parts.map((p) => [p.id, primitive({ ...p, size: resolvedSize(p, parts) })]),
  );
  return parts
    .filter((p) => !tools.has(p.id))
    .map((part) => {
      const base = geometry.get(part.id)!;
      if (!part.operation) return { part, faces: base };
      const tool = geometry.get(part.operation.tool)!;
      const cut = part.operation.kind === 'subtract';
      return {
        part,
        faces: [
          ...clip(base, planes(tool), cut ? 'outside' : 'inside'),
          ...clip(tool, planes(base), cut ? 'wall' : 'cap'),
        ],
      };
    });
}
