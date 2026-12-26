import { it, expect } from 'vitest';
import { modelPart, type ModelPart, type Vector3, EARTH_GRAVITY } from '@opsis/schema';
import { sceneSolids, loadAt } from './loads';
import { bounds, explode } from './geometry';
import { motionBounds, pose, readingAt } from './motion';
import { shadedSurfaces } from './lighting';
const box: ModelPart = { ...modelPart('box', 'box', 0), position: [0, 0, 0], material: 'steel' };
const joint = { kind: 'slider', period: 2, travel: 500, axis: 'Y', pivot: [0, 0, 0] } as const;
function study(part: ModelPart, gravity = EARTH_GRAVITY) {
  return sceneSolids({ version: 1, parts: [part], gravity })[0]!;
}
it('balances gravity and offset forces on a stationary solid with a reaction at its origin', () => {
  const body = study({ ...box, load: { force: [0, -20, 0], offset: [100, 0, 0] } });
  const result = loadAt(body, 0)!;
  expect(result.force[1]).toBeCloseTo(7.85 * EARTH_GRAVITY + 20, 8);
  expect(result.moment[2]).toBeCloseTo(2, 8);
  expect(loadAt(study({ ...box, material: undefined }), 0)).toBeNull();
});
it('uses the parallel axis term, angular acceleration and the rotating lever arm at a hinge', () => {
  const body = study({
    ...box,
    joint: { ...joint, pivot: [-50, 0, 0], kind: 'hinge', axis: 'Z', travel: 90 },
    load: { force: [0, -20, 0], offset: [50, 0, 0] },
  });
  const start = loadAt(body, 0)!;
  const alpha = Math.PI ** 3 / 4;
  const inertia = 7.85 * (0.1 ** 2 / 6 + 0.05 ** 2);
  expect(start.moment[2]).toBeCloseTo(inertia * alpha + 7.85 * EARTH_GRAVITY * 0.05 + 2, 9);
  expect(loadAt(body, 1)!.moment[2]).toBeCloseTo(-inertia * alpha, 9);
  expect(loadAt(body, 0.5)!.power).toBeCloseTo(
    (loadAt(body, 0.5)!.moment[2] * Math.PI ** 2) / 4,
    9,
  );
});
it('a constant-speed rotor needs centripetal support and a gyroscopic couple off a principal axis', () => {
  const body = study(
    {
      ...box,
      size: [200, 100, 100],
      rotation: [0, 0, 45],
      joint: { ...joint, kind: 'motor', pivot: [-100, 0, 0] },
    },
    0,
  );
  const load = loadAt(body, 0, 0)!;
  expect(load.force[0]).toBeCloseTo(-15.7 * 0.1 * Math.PI ** 2, 9);
  expect(load.power).toBeCloseTo(0);
  expect(Math.abs(load.moment[2])).toBeCloseTo((15.7 * 0.1 * 0.1 * 1.5 * Math.PI ** 2) / 12, 9);
});
it('lets a slider fall to its stop and keeps the same pose when scrubbing or exploding', () => {
  const body = study({ ...box, joint: { ...joint, pivot: [0, 0, 0], responsive: true } });
  const fall = -EARTH_GRAVITY * 5;
  expect(readingAt(body, 0.1)!.position).toBeCloseTo(fall);
  expect(loadAt(body, 0.1)!.force[1]).toBeCloseTo(0);
  expect(loadAt(body, 0.5)!.force[1]).toBeCloseTo(7.85 * EARTH_GRAVITY);
  expect(bounds(pose([body], 1)).center[1]).toBeCloseTo(-500);
  expect(motionBounds([body]).center[1]).toBeCloseTo(-250);
  const display = explode([body, study(box)], 0.5);
  expect(readingAt(display[0]!, 0.1)!.position).toBeCloseTo(fall);
  expect(bounds(pose([body], 0.1)).center[1]).toBeCloseTo(fall);
});
it('derives spring equilibrium from the actual mass and natural period, independent of rendering quality', () => {
  const part: ModelPart = {
    ...box,
    shape: 'sphere',
    joint: { ...joint, kind: 'spring', pivot: [0, 0, 0], travel: 0, responsive: true },
    load: { force: [0, 10, 0], offset: [0, 0, 0] as Vector3 },
  };
  const spring = study(part, 0);
  const reading = readingAt(spring, 10)!;
  // At five periods the transient is small but measurable. Verify F = -kx - cv
  // at that instant, then the limiting equilibrium separately.
  const mass = loadAt(spring, 0, 0)!.mass;
  const stiffness = mass * Math.PI ** 2;
  const damping = 2 * 0.2 * mass * Math.PI;
  expect(loadAt(spring, 10, 0)!.force[1]).toBeCloseTo(
    -(stiffness * reading.position + damping * reading.velocity) / 1000,
    9,
  );
  expect(readingAt(spring, 60)!.position).toBeCloseTo(10000 / stiffness, 9);
  expect(loadAt(spring, 60, 0)!.force[1]).toBeCloseTo(-10, 9);
  expect(readingAt(shadedSurfaces([spring], [part])[0]!, 0.5)).toEqual(readingAt(spring, 0.5));
});
