import type { ModelPart, Vector3 } from './model-scene';

type Body = { part: ModelPart; size: Vector3 };
type Gap = { lower: number; upper: number; separation: number };
type Layout = { axis: number; gaps: Gap[] };

// Motion on parallel rails makes the transverse offsets constant. A sphere's
// excluded interval is the chord through the rounded Minkowski boundary.
function separation(a: Body, b: Body, axis: number) {
  const radius =
    (a.part.shape === 'sphere' ? a.size[0] / 2 : 0) +
    (b.part.shape === 'sphere' ? b.size[0] / 2 : 0);
  let axial = 0,
    squared = 0;
  for (const i of [0, 1, 2] as const) {
    const half =
      (a.part.shape === 'box' ? a.size[i] / 2 : 0) + (b.part.shape === 'box' ? b.size[i] / 2 : 0);
    if (i === axis) axial = half;
    else {
      const distance = Math.abs(a.part.position[i] - b.part.position[i]) - half;
      if (radius === 0 && distance >= 0) return;
      squared += Math.max(0, distance) ** 2;
    }
  }
  if (radius && squared >= radius ** 2) return;
  return axial + Math.sqrt(radius ** 2 - squared);
}

export function impactLayout(
  parts: ModelPart[],
  sizeOf: (part: ModelPart, parts: ModelPart[]) => Vector3,
): Layout | { error: string } {
  const joint = parts.find((part) => part.joint)?.joint;
  if (!joint) return { error: 'Add a load-driven slider before enabling impacts.' };
  const axis = 'XYZ'.indexOf(joint.axis);
  const bodies = parts.map((part) => ({ part, size: sizeOf(part, parts) }));
  const gaps: Gap[] = [];
  for (const [i, a] of bodies.entries()) {
    const { part, size } = a;
    const j = part.joint;
    if (j && (j.kind !== 'slider' || !j.responsive || !j.travel || j.axis !== joint.axis))
      return {
        error:
          'Impacts require load-driven sliders with nonzero travel on one shared axis. Disable impacts to use other joints.',
      };
    const sphere = part.shape === 'sphere' && size[0] === size[1] && size[1] === size[2];
    if (
      part.operation ||
      (part.shape !== 'box' && !sphere) ||
      part.rotation.some((angle) => angle !== 0)
    )
      return {
        error:
          'Use unrotated solid boxes or round spheres, or disable impacts to inspect other geometry.',
      };
    for (let k = 0; k < i; k++) {
      const b = bodies[k]!;
      if (!j && !b.part.joint) continue;
      const distance = separation(a, b, axis);
      if (distance === undefined) continue;
      const delta = part.position[axis]! - b.part.position[axis]!;
      if (Math.abs(delta) < distance - 1e-8)
        return {
          error:
            'Separate ' +
            part.id +
            ' and ' +
            b.part.id +
            ' before enabling impacts. They overlap at rest.',
        };
      gaps.push({ lower: delta < 0 ? i : k, upper: delta < 0 ? k : i, separation: distance });
    }
  }
  return { axis, gaps };
}
