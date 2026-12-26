import { cross, dot, type Vector3 as V } from '@opsis/schema';
import { add, normal, scale, subtract, unit, type Solid, type Triangle } from './geometry';

type Surface = { face: Triangle; n: V; edges: V[] };
type Tree = { low: V; high: V; left?: Tree; right?: Tree; items?: Surface[] };
export type Contact = 'overlap' | 'contact';
const tolerance = 1e-7;
const dimensions = [0, 1, 2] as const;
const cache = new WeakMap<Solid, Tree>();

/** A spatial hierarchy over the actual triangles, including cut walls and imported shells. */
function tree(items: Surface[]): Tree {
  const low: V = [Infinity, Infinity, Infinity],
    high: V = [-Infinity, -Infinity, -Infinity];
  for (const { face } of items)
    for (const v of face)
      for (const i of dimensions) {
        low[i] = Math.min(low[i], v[i]);
        high[i] = Math.max(high[i], v[i]);
      }
  if (items.length <= 6) return { low, high, items };
  const span = subtract(high, low);
  const axis = span.indexOf(Math.max(...span));
  const key = ({ face: [a, b, c] }: Surface) => a[axis]! + b[axis]! + c[axis]!;
  items.sort((a, b) => key(a) - key(b));
  const middle = items.length >> 1;
  return { low, high, left: tree(items.slice(0, middle)), right: tree(items.slice(middle)) };
}
function index(solid: Solid) {
  let prior = cache.get(solid);
  if (!prior) {
    prior = tree(
      solid.faces.map((face) => ({
        face,
        n: unit(normal(face)),
        edges: face.map((v, i) => subtract(face[(i + 1) % 3]!, v)),
      })),
    );
    cache.set(solid, prior);
  }
  return prior;
}

function project([a, b, c]: Triangle, axis: V) {
  const x = dot(a, axis),
    y = dot(b, axis),
    z = dot(c, axis);
  return [Math.min(x, y, z), Math.max(x, y, z)] as const;
}
function gap(a: Surface, b: Surface, axis: V) {
  const [al, ah] = project(a.face, axis),
    [bl, bh] = project(b.face, axis);
  return Math.max(al - bh, bl - ah);
}
// Transverse faces may still meet only at a vertex (e.g. a shaft
// touching a rim). Require a positive common interval on the plane line.
function section(a: Surface, b: Surface, line: V) {
  const distances = a.face.map((p) => dot(b.n, subtract(p, b.face[0])));
  if (Math.min(...distances) >= -tolerance || Math.max(...distances) <= tolerance) return;
  const points: number[] = [];
  for (const [i, v] of a.face.entries()) {
    const u = distances[i]!,
      w = distances[(i + 1) % 3]!;
    if (u === 0) points.push(dot(line, v));
    else if (u * w < 0) points.push(dot(line, v) + (dot(line, a.edges[i]!) * u) / (u - w));
  }
  return [Math.min(...points), Math.max(...points)] as const;
}

// Separating axes of two triangles. The in-plane edge normals also cover
// coplanar faces. Same-facing coplanar patches share material on the inside.
function intersect(a: Surface, b: Surface, pad: number): Contact | undefined {
  if (gap(a, b, a.n) > pad || gap(a, b, b.n) > pad) return;
  let commonArea = true;
  for (const s of [a, b])
    for (const edge of s.edges) {
      const separation = gap(a, b, unit(cross(s.n, edge)));
      if (separation > pad) return;
      if (separation >= -tolerance) commonArea = false;
    }
  for (const u of a.edges) for (const v of b.edges) if (gap(a, b, unit(cross(u, v))) > pad) return;
  if (pad > tolerance) return 'contact';
  const direction = cross(a.n, b.n);
  if (Math.hypot(...direction) < 1e-12)
    return commonArea && dot(a.n, b.n) > 0 ? 'overlap' : 'contact';
  const line = unit(direction);
  const first = section(a, b, line),
    second = section(b, a, line);
  return first &&
    second &&
    Math.min(first[1], second[1]) - Math.max(first[0], second[0]) > tolerance
    ? 'overlap'
    : 'contact';
}

export type Budget = { remaining: number };
export function spend(budget: Budget, amount = 1) {
  budget.remaining -= amount;
  if (budget.remaining < 0) throw budget;
}

function traverse(a: Tree, b: Tree, pad: number, budget: Budget): Contact | undefined {
  spend(budget);
  for (const i of dimensions) if (a.low[i] - b.high[i] > pad || b.low[i] - a.high[i] > pad) return;
  let result: Contact | undefined;
  if (a.items && b.items) {
    for (const x of a.items)
      for (const y of b.items) {
        spend(budget);
        const hit = intersect(x, y, pad);
        if (hit === 'overlap' || (hit && pad > tolerance)) return hit;
        result ??= hit;
      }
  } else {
    if (a.items) return traverse(b, a, pad, budget);
    result = traverse(a.left!, b, pad, budget);
    if (result === 'overlap' || (result && pad > tolerance)) return result;
    return traverse(a.right!, b, pad, budget) ?? result;
  }
  return result;
}

/** A contained shell can overlap without crossing any face. An oriented solid
 * angle sum cancels cavities. Reject boundary points before summing. */
function inside(point: V, other: Solid, budget: Budget) {
  const { low, high } = index(other);
  for (const i of dimensions)
    if (point[i] <= low[i] + tolerance || point[i] >= high[i] - tolerance) return false;
  spend(budget, other.faces.length);
  let sum = 0;
  for (const face of other.faces) {
    const a = subtract(face[0], point),
      b = subtract(face[1], point),
      c = subtract(face[2], point);
    const n = unit(normal(face));
    if (
      Math.abs(dot(n, a)) <= tolerance &&
      [a, b, c].every((v, i, vs) => {
        const w = vs[(i + 1) % 3]!;
        return dot(cross(v, w), n) >= -tolerance * Math.hypot(...subtract(w, v));
      })
    )
      return false;
    const x = Math.hypot(...a),
      y = Math.hypot(...b),
      z = Math.hypot(...c);
    sum +=
      2 *
      Math.atan2(dot(a, cross(b, c)), x * y * z + dot(a, b) * z + dot(b, c) * x + dot(c, a) * y);
  }
  return Math.abs(sum) > 2 * Math.PI;
}

function contained(body: Solid, other: Solid, budget: Budget) {
  const tested = new Set<string>();
  for (const face of body.faces) {
    for (const p of face) {
      const key = p.join(',');
      if (tested.has(key)) continue;
      tested.add(key);
      if (inside(p, other, budget)) return true;
    }
    // A face may lie inside even when all three corners are on the boundary.
    if (inside(scale(add(add(face[0], face[1]), face[2]), 1 / 3), other, budget)) return true;
  }
  return false;
}

// If the perpendicular projection is outside a face, the nearest point
// lies on a segment, including its endpoints.
function distanceToFace(point: V, face: Triangle) {
  const n = unit(normal(face));
  let interior = true;
  let distance = Infinity;
  for (const [i, v] of face.entries()) {
    const edge = subtract(face[(i + 1) % 3]!, v);
    const offset = subtract(point, v);
    if (dot(n, cross(edge, offset)) < 0) interior = false;
    const fraction = Math.min(1, Math.max(0, dot(offset, edge) / (dot(edge, edge) || 1)));
    distance = Math.min(distance, Math.hypot(...subtract(offset, scale(edge, fraction))));
  }
  return interior && dot(n, n) > 0 ? Math.abs(dot(subtract(point, face[0]), n)) : distance;
}

function sphereGap(center: V, radius: number, other: Solid, budget: Budget) {
  if (other.round) {
    const { center: origin, radius: r, cylinder } = other.round;
    const delta = subtract(center, origin);
    if (!cylinder) return Math.hypot(...delta) - r - radius;
    const { axis, half, bore } = cylinder;
    const axial = dot(delta, axis);
    const radial = Math.hypot(...subtract(delta, scale(axis, axial)));
    return (
      Math.hypot(Math.max(0, Math.abs(axial) - half), Math.max(0, radial - r, bore - radial)) -
      radius
    );
  }
  spend(budget, other.faces.length);
  let distance = Infinity;
  for (const face of other.faces) {
    distance = Math.min(distance, distanceToFace(center, face));
    if (distance < radius - tolerance) return distance - radius;
  }
  return inside(center, other, budget) ? -radius : distance - radius;
}

// Signed separation for spheres and parallel annular cylinders. A shaft
// wholly in a bore is outside the material even when outer bounds overlap.
function radialGap(a: Solid, b: Solid, budget: Budget) {
  if (a.round && !a.round.cylinder) return sphereGap(a.round.center, a.round.radius, b, budget);
  if (b.round && !b.round.cylinder) return sphereGap(b.round.center, b.round.radius, a, budget);
  if (!a.round || !b.round) return;
  const { radius: r, cylinder: u } = a.round,
    { radius: s, cylinder: v } = b.round;
  const delta = subtract(a.round.center, b.round.center);
  if (!u || !v || Math.hypot(...cross(u.axis, v.axis)) > 1e-10) return;
  const axial = dot(delta, u.axis);
  const radial = Math.hypot(...subtract(delta, scale(u.axis, axial)));
  return Math.max(
    Math.abs(axial) - u.half - v.half,
    radial - r - s,
    u.bore - radial - s,
    v.bore - radial - r,
  );
}

export function possibleContact(a: Solid, b: Solid, padding: number, budget: Budget) {
  const radial = radialGap(a, b, budget);
  if (radial !== undefined) return radial <= padding + tolerance;
  return !!traverse(index(a), index(b), padding + tolerance, budget);
}
export function contact(a: Solid, b: Solid, budget: Budget): Contact | undefined {
  const radial = radialGap(a, b, budget);
  if (radial !== undefined)
    return radial > tolerance ? undefined : radial < -tolerance ? 'overlap' : 'contact';
  const left = index(a),
    right = index(b);
  for (const i of dimensions)
    if (left.low[i] - right.high[i] > tolerance || right.low[i] - left.high[i] > tolerance) return;
  const hit = traverse(left, right, tolerance, budget);
  if (hit === 'overlap' || contained(a, b, budget) || contained(b, a, budget)) return 'overlap';
  return hit;
}
