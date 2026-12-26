import { dot, MODEL_DENSITIES, type Vector3 } from '@opsis/schema';
import { add, bounds, normal, scale, subtract, type Solid } from './geometry';

/** Integrate signed tetrahedra relative to a nearby point for numerical stability.
 * Reversed inner walls subtract both volume and first moment. */
export function properties(solid: Solid) {
  let volume = 0,
    area = 0;
  let moment: Vector3 = [0, 0, 0];
  const { part, faces } = solid;
  // A cut may leave only a very thin slice far from the primitive's center.
  // Center the integration on the remaining geometry to avoid cancelling large moments.
  const { center: origin, size } = bounds([solid]);
  for (const face of faces) {
    const n = normal(face);
    const a = subtract(face[0], origin),
      b = subtract(face[1], origin),
      c = subtract(face[2], origin);
    const signed = dot(n, a) / 6;
    area += Math.hypot(...n) * 0.5;
    volume += signed;
    moment = add(moment, scale(add(add(a, b), c), signed / 4));
  }
  const center = volume > 0 ? add(origin, scale(moment, 1 / volume)) : null;
  const mass = part.material ? (Math.max(0, volume) * MODEL_DENSITIES[part.material]) / 1e9 : null;
  return { part, area, volume: Math.max(0, volume), center, mass, size };
}

export function assemblyMass(items: ReturnType<typeof properties>[]) {
  let mass = 0;
  let moment: Vector3 = [0, 0, 0];
  for (const item of items) {
    if (item.mass === null || !item.center) return null;
    mass += item.mass;
    moment = add(moment, scale(item.center, item.mass));
  }
  return mass ? { mass, center: scale(moment, 1 / mass) } : null;
}

export function billOfMaterials(items: ReturnType<typeof properties>[]) {
  const header =
    'Part,Assembly,Material,X mm,Y mm,Z mm,Area mm2,Volume mm3,Mass kg,Centroid X mm,Centroid Y mm,Centroid Z mm';
  function cell(s: string) {
    const text = /^[\s]*[=+@-]/.test(s) ? "'" + s : s;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  return (
    [
      header,
      ...items.map(({ part, size, area, volume, mass, center }) =>
        [
          cell(part.name),
          cell(part.assembly ?? ''),
          cell(part.material ?? ''),
          ...size,
          area,
          volume,
          mass,
          ...(center ?? ['', '', '']),
        ].join(','),
      ),
    ].join('\r\n') + '\r\n'
  );
}
