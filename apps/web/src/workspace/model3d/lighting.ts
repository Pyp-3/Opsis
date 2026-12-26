import { dot, resolvedSize, type ModelPart, type Vector3 } from '@opsis/schema';
import { primitive, add, normal, scale, unit, type Solid } from './geometry';

type Normals = [Vector3, Vector3, Vector3];
const prepared = new WeakMap<Solid, Normals[]>();

/** Share normals only across curved surfaces. Keep caps, bores and sharp
 * shoulders separate. Repeated triangles on a plane get one vote per corner. */
export function surfaceNormals(solid: Solid) {
  const prior = prepared.get(solid);
  if (prior) return prior;
  const smooth = solid.part.shape === 'sphere' || solid.part.shape === 'cylinder';
  const faces = solid.faces.map((face) => unit(normal(face)));
  const groups = new Map<string, Vector3[]>();
  if (smooth)
    for (const [i, triangle] of solid.faces.entries()) {
      const n = faces[i]!;
      for (const point of triangle) {
        const key = point.join(',');
        const normals = groups.get(key);
        if (!normals) groups.set(key, [n]);
        else if (!normals.some((v) => dot(n, v) > 1 - 1e-8)) normals.push(n);
      }
    }
  const result = solid.faces.map(([a, b, c], i): Normals => {
    const n = faces[i]!;
    function corner(point: Vector3) {
      const neighbours = groups.get(point.join(','))!;
      let sum: Vector3 = [0, 0, 0];
      for (const v of neighbours) if (dot(n, v) > 0.8) sum = add(sum, v);
      return unit(sum);
    }
    return smooth ? [corner(a), corner(b), corner(c)] : [n, n, n];
  });
  prepared.set(solid, result);
  return result;
}

/** Camera-relative key light, cool ambient fill and a small specular highlight. */
export function lightMeter(forward: Vector3, up: Vector3, right: Vector3) {
  const key = unit(add(add(scale(forward, 0.65), up), scale(right, -0.55)));
  const half = unit(add(key, forward));
  return (n: Vector3) => {
    const diffuse = Math.max(0, dot(key, n));
    return 0.45 + 0.55 * diffuse + 0.1 * dot(n, up) + 0.22 * Math.max(0, dot(n, half)) ** 26;
  };
}

/** More angular samples remove stair steps on smooth silhouettes. Bound the
 * extra triangles per scene. Calculations and exports retain the original mesh. */
export function shadedSurfaces(solids: Solid[], parts: ModelPart[]) {
  const spheres = solids.filter((s) => s.part.shape === 'sphere').length;
  const segments = spheres <= 4 ? 64 : spheres <= 12 ? 40 : 24;
  return solids.map((solid) => {
    const { part } = solid;
    if (
      part.operation ||
      (part.shape !== 'cylinder' && (part.shape !== 'sphere' || segments === 24))
    )
      return solid;
    return {
      ...solid,
      faces: primitive(
        { ...part, size: resolvedSize(part, parts) },
        undefined,
        part.shape === 'sphere' ? segments : 64,
      ),
    };
  });
}
