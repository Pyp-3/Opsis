import { contactLoad, withImpacts, unresolved } from './impacts';
import {
  EARTH_GRAVITY,
  simulationDuration,
  cross,
  dot,
  rotate,
  radians,
  type ModelScene,
  type Vector3 as V,
} from '@opsis/schema';
import { add, scale, subtract, type Solid } from './geometry';
import { buildSolids } from './solids';
import { properties } from './engineering';
import { readingAt } from './motion';

const zero: V = [0, 0, 0];

/** Resolve before shading or exploding, so display tessellation cannot change the trajectory. */
export function sceneSolids(scene: ModelScene): Solid[] {
  const { gravity = EARTH_GRAVITY } = scene;
  const solids = buildSolids(scene.parts).map((solid) => {
    const { joint, load } = solid.part;
    if (!joint?.responsive) return solid;
    const { mass } = properties(solid);
    if (!mass) return { ...solid, axialAcceleration: 0 };
    const axis = 'XYZ'.indexOf(joint.axis);
    const acceleration = (load?.force[axis] ?? 0) / mass - (axis === 1 ? gravity : 0);
    return { ...solid, axialAcceleration: acceleration * 1000 };
  });
  return scene.restitution === undefined
    ? solids
    : withImpacts(solids, scene.restitution, simulationDuration(scene.parts, scene.town));
}

// Only the column I·axis is needed for fixed-axis motion. Integrate r×(axis×r)
// over signed tetrahedra about the centroid, including reversed cavity walls.
// For a quadratic, each tetra's integral is V/20 times the values at its three
// corner vectors and their sum. Convert kg mm² to kg m² once, at the end.
function inertiaColumn(solid: Solid, center: V, axis: V, density: number) {
  let column: V = [0, 0, 0];
  for (const face of solid.faces) {
    const a = subtract(face[0], center),
      b = subtract(face[1], center),
      c = subtract(face[2], center);
    const factor = dot(a, cross(b, c)) / 120;
    for (const r of [a, b, c, add(add(a, b), c)])
      column = add(column, scale(cross(r, cross(axis, r)), factor));
  }
  return scale(column, density / 1e6);
}

function dynamics(solid: Solid) {
  const { mass, center, volume, size } = properties(solid);
  if (!mass || !center) return null;
  const { part } = solid;
  const { joint } = part;
  const turning = joint?.kind === 'hinge' || joint?.kind === 'motor';
  const axis: V = [0, 0, 0];
  if (joint) axis['XYZ'.indexOf(joint.axis)] = 1;
  // For a beam, reactions are taken at the clamp. The elastic model
  // idealizes external and transferred loads at the free face center.
  const end: V = [0, 0, 0];
  if (part.elasticity) {
    const i = 'XYZ'.indexOf(part.elasticity.axis);
    end[i] = size[i]! * (part.elasticity.fixed === 'negative' ? 0.5 : -0.5);
  }
  const pivot = turning ? joint.pivot : scale(end, -1);
  return {
    mass,
    axis,
    turning,
    arm: subtract(subtract(center, part.position), pivot),
    appliedArm: subtract(part.elasticity ? end : (part.load?.offset ?? zero), pivot),
    inertia: turning ? inertiaColumn(solid, center, axis, mass / volume) : zero,
  };
}
const prepared = new WeakMap<Solid, ReturnType<typeof dynamics>>();

/** Newton–Euler reaction required at a joint (or fixed part center). Rail contact loads act along the slider axis through the center.
 * Force is in N, moment in N·m and mechanical power in W. */
export function loadAt(solid: Solid, seconds: number, gravity = EARTH_GRAVITY) {
  if (!prepared.has(solid)) prepared.set(solid, dynamics(solid));
  const body = prepared.get(solid);
  if (!body || unresolved(solid, seconds)) return null;
  const { mass, axis, turning } = body;
  const sample = readingAt(solid, seconds) ?? { position: 0, velocity: 0, acceleration: 0 };
  const angle = scale(axis, turning ? sample.position : 0);
  const rate = turning ? radians(sample.velocity) : sample.velocity / 1000;
  const accel = turning ? radians(sample.acceleration) : sample.acceleration / 1000;
  const arm = scale(rotate(body.arm, angle), 0.001);
  const point = scale(rotate(body.appliedArm, angle), 0.001);
  const tangent = cross(axis, arm);
  const acceleration = turning
    ? add(scale(tangent, accel), scale(cross(axis, tangent), rate ** 2))
    : scale(axis, accel);
  const weight: V = [0, -mass * gravity, 0];
  const applied = solid.part.load?.force ?? zero;
  const required = subtract(scale(acceleration, mass), weight);
  const transferred = contactLoad(solid, seconds);
  const force = subtract(subtract(required, applied), transferred);
  const inertia = rotate(body.inertia, angle);
  const spin = add(scale(inertia, accel), scale(cross(axis, inertia), rate ** 2));
  const endLoad = solid.part.elasticity ? add(applied, transferred) : applied;
  const moment = add(spin, subtract(cross(arm, required), cross(point, endLoad)));
  const effort = dot(axis, turning ? moment : force);
  return {
    mass,
    force,
    moment,
    acceleration,
    effort,
    power: effort * rate,
    turning,
    weight,
    transferred,
  };
}
