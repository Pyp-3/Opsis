import {
  dot,
  rotate,
  visibleModelParts,
  resolvedSize,
  type ModelPart,
  type Vector3,
} from '@opsis/schema';
import {
  add,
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

/** Aligned through bores share the two rims' angular samples. Connecting them
 * directly avoids clipping each end cap into hundreds of narrow triangles. */
function throughBore(base: ModelPart, tool: ModelPart) {
  if (
    base.shape !== 'cylinder' ||
    tool.shape !== 'cylinder' ||
    base.rotation.some((angle, i) => angle !== tool.rotation[i]) ||
    tool.size[0] >= base.size[0] ||
    tool.size[2] >= base.size[2]
  )
    return false;
  const axis = rotate([0, 1, 0], base.rotation);
  const delta = subtract(tool.position, base.position);
  const offset = dot(axis, delta);
  return (
    Math.hypot(...subtract(delta, scale(axis, offset))) < epsilon &&
    tool.size[1] >= base.size[1] + 2 * Math.abs(offset)
  );
}

// Keep exact radial dimensions for mating surfaces. Contact must not
// depend on whether the two display polygons happen to share a vertex.
function primitiveSolid(part: ModelPart, body: ModelPart, bore?: Vector3): Solid {
  const solid: Solid = { part, faces: primitive(body, bore) };
  const [x, y, z] = body.size;
  if (x !== z || (bore && bore[0] !== bore[2])) return solid;
  const round = { center: body.position, radius: x / 2 };
  if (part.shape === 'sphere' && x === y) solid.round = round;
  if (part.shape === 'cylinder') {
    const axis = rotate([0, 1, 0], part.rotation);
    const joint = part.joint;
    if (
      joint &&
      (joint.kind === 'hinge' || joint.kind === 'motor') &&
      Math.abs(axis['XYZ'.indexOf(joint.axis)]!) < 1 - 1e-12
    )
      return solid;
    solid.round = { ...round, cylinder: { axis, half: y / 2, bore: (bore?.[0] ?? 0) / 2 } };
  }
  return solid;
}

export function buildSolids(parts: ModelPart[]): Solid[] {
  const resolved = new Map(parts.map((p) => [p.id, { ...p, size: resolvedSize(p, parts) }]));
  return visibleModelParts(parts).map((part) => {
    const body = resolved.get(part.id)!;
    if (!part.operation) return primitiveSolid(part, body);
    const cutter = resolved.get(part.operation.tool)!;
    const cut = part.operation.kind === 'subtract';
    if (cut && throughBore(body, cutter)) return primitiveSolid(part, body, cutter.size);
    const base = primitive(body),
      tool = primitive(cutter);
    return {
      part,
      faces: [
        ...clip(base, planes(tool), cut ? 'outside' : 'inside'),
        ...clip(tool, planes(base), cut ? 'wall' : 'cap'),
      ],
    };
  });
}

/** Cuts can leave a long edge opposite two shorter ones. Weld repeated points,
 * then split those edges before emitting an indexed or printable surface. */
export function stitchedFaces({ part, faces }: Solid): Triangle[] {
  if (!part.operation) return faces;
  const unique = new Map<string, Vector3>();
  function weld(v: Vector3) {
    const key = v.map((x) => Math.round(x / epsilon)).join(',');
    const prior = unique.get(key);
    if (prior) return prior;
    unique.set(key, v);
    return v;
  }
  const welded = faces.map((face) => face.map(weld));
  const result: Triangle[] = [];
  const sorted = [...unique.values()].sort((a, b) => a[0] - b[0]);
  for (const triangle of welded) {
    const border: Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      const a = triangle[i]!,
        b = triangle[(i + 1) % 3]!,
        edge = subtract(b, a),
        length = dot(edge, edge);
      const middle: { t: number; point: Vector3 }[] = [];
      const low = Math.min(a[0], b[0]) - epsilon,
        high = Math.max(a[0], b[0]) + epsilon;
      for (const point of sorted) {
        if (point[0] > high) break;
        if (point === a || point === b || point[0] < low) continue;
        const t = dot(subtract(point, a), edge) / length;
        if (t > 0 && t < 1 && Math.hypot(...subtract(add(a, scale(edge, t)), point)) < epsilon)
          middle.push({ t, point });
      }
      border.push(a, ...middle.sort((l, r) => l.t - r.t).map((m) => m.point));
    }
    const a = triangle[0]!,
      b = triangle[1]!,
      c = triangle[2]!;
    if (border.length === 3) {
      result.push([a, b, c]);
      continue;
    }
    const center = scale(add(add(a, b), c), 1 / 3);
    border.forEach((v, i) => result.push([center, v, border[(i + 1) % border.length]!]));
  }
  return result;
}
