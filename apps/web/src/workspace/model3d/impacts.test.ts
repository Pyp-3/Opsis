import { expect, it } from 'vitest';
import { modelPart, type ModelPart, type ModelScene } from '@opsis/schema';
import { sceneSolids, loadAt } from './loads';
import { motionBounds, pose, readingAt } from './motion';
import { contactsAt, scanMotion } from './collision';
import { bounds } from './geometry';

const mass: ModelPart = {
  ...modelPart('cube', 'box', 0),
  material: 'steel',
  position: [0, 350, 0],
  joint: { kind: 'slider', axis: 'Y', responsive: true, pivot: [0, 0, 0], period: 2, travel: 450 },
};
const pad: ModelPart = {
  ...modelPart('pad', 'box', 1),
  position: [0, -10, 0],
  size: [400, 20, 300],
  material: 'pine',
};
const scene: ModelScene = { version: 1, gravity: 10, restitution: 0.5, parts: [mass, pad] };
const t = Math.sqrt(0.06);
it('seeks either side of a bounce without penetrating or changing an existing detection-only scene', () => {
  const bodies = sceneSolids(scene);
  const body = bodies[0]!;
  expect(readingAt(body, t + 0.01)!.velocity).toBeCloseTo(5000 * t - 100, 7);
  expect(readingAt(body, t * 1.5)!.position).toBeCloseTo(-225, 7);
  expect(readingAt(body, 0.1)!.position).toBeCloseTo(-50, 8);
  expect(bounds([pose(bodies, t * 1.5)[0]!]).center[1]).toBeCloseTo(125, 7);
  expect(contactsAt(bodies, t).pairs[0]?.state).toBe('contact');
  expect(scanMotion(bodies, 2).pairs[0]!.seconds).toBeCloseTo(t, 8);
  expect(
    readingAt(sceneSolids({ ...scene, restitution: undefined })[0]!, 0.3)?.position,
  ).toBeCloseTo(-450, 7);
});
it('reports equal and opposite impulses, resolves a resting contact and separates impulse from sustained load', () => {
  const [block, base] = sceneSolids({ ...scene, restitution: 0 });
  const expected = 7.85 * t * 10;
  expect(block!.impact?.events[0]?.impulse).toBeCloseTo(expected, 8);
  expect(base!.impact?.events[0]?.impulse).toBeCloseTo(-expected, 8);
  expect(loadAt(base!, 0.1, 10)!.force[1]).toBeCloseTo(12, 8);
  expect(loadAt(base!, 0.3, 10)!.force[1]).toBeCloseTo(90.5, 8);
  expect(loadAt(block!, 0.3, 10)!.force[1]).toBeCloseTo(0, 8);
  expect(loadAt(block!, 0.3, 10)!.transferred[1]).toBeCloseTo(78.5, 8);
  expect(readingAt(block!, 1)!.position).toBeCloseTo(-300, 8);
});
it('settles diminishing bounces, keeps exact elastic energy and never drifts below the floor', () => {
  const bouncing = sceneSolids(scene)[0]!;
  const elastic = sceneSolids({ ...scene, restitution: 1 })[0]!;
  expect(readingAt(elastic, 6 * t)!.position).toBeCloseTo(0, 8);
  expect(readingAt(bouncing, 1)!.position).toBeCloseTo(-300, 7);
  expect(readingAt(bouncing, 1)!.velocity).toBeCloseTo(0, 7);
  for (let i = 0; i < 200; i++)
    expect(readingAt(bouncing, i / 100)!.position).toBeGreaterThanOrEqual(-300.000001);
});
it('conserves axial momentum and transfers velocity between unequal moving masses on X', () => {
  const first: ModelPart = {
    ...mass,
    position: [0, 0, 0],
    joint: { ...mass.joint!, axis: 'X' },
    load: { force: [7.85, 0, 0], offset: [0, 0, 0] },
  };
  const other: ModelPart = {
    ...first,
    id: 'target',
    position: [225, 0, 0],
    size: [100, 200, 100],
    load: undefined,
  };
  const bodies = sceneSolids({ ...scene, gravity: 0, restitution: 1, parts: [first, other] });
  const u = readingAt(bodies[0]!, 0.51)!.velocity - 10;
  const v = readingAt(bodies[1]!, 0.51)!.velocity;
  expect(u + 2 * v).toBeCloseTo(500, 6);
  expect(v - u).toBeCloseTo(500, 6);
  expect(u * u + 2 * v * v).toBeCloseTo(500 * 500, 5);
  expect(motionBounds(bodies).size[0]).toBeGreaterThan(400);
});
it('holds a stack at rest under shared gravity and a downward point load, independent of part order', () => {
  const middle: ModelPart = { ...mass, position: [0, 50, 0] };
  const top: ModelPart = {
    ...mass,
    id: 'top',
    position: [0, 150, 0],
    load: { force: [0, -10, 0], offset: [0, 0, 0] },
  };
  for (const parts of [
    [pad, middle, top],
    [top, middle, pad],
  ]) {
    const bodies = sceneSolids({ ...scene, parts });
    const base = bodies.find((s) => s.part.id === 'pad')!;
    expect(loadAt(base, 1, 10)!.transferred[1]).toBeCloseTo(-167, 6);
    expect(contactsAt(bodies, 1).pairs.map((p) => p.state)).toEqual(['contact', 'contact']);
  }
});
it('uses the true chord for a sphere near a box corner even between frames', () => {
  const ball: ModelPart = { ...mass, shape: 'sphere', position: [230, 350, 0] };
  const bodies = sceneSolids({ ...scene, parts: [ball, pad] });
  expect(bodies[0]?.impact?.events[0]?.seconds).toBeCloseTo(Math.sqrt(0.062), 8);
  expect(contactsAt(bodies, Math.sqrt(0.062)).pairs[0]?.state).toBe('contact');
});

it('reports a partial trajectory when an elastic ricochet train exceeds the work bound', () => {
  const bodies = sceneSolids({
    ...scene,
    restitution: 1,
    parts: [{ ...mass, position: [0, 50.01, 0] }, pad],
  });
  expect(contactsAt(bodies, 0.01).incomplete).toBe(false);
  expect(contactsAt(bodies, 2).incomplete).toBe(true);
  expect(scanMotion(bodies, 2).incomplete).toBe(true);
  expect(loadAt(bodies[0]!, 2, 10)).toBeNull();
});

it('holds at the actual slider limit when an obstacle is beyond it', () => {
  const bodies = sceneSolids({
    ...scene,
    parts: [{ ...mass, joint: { ...mass.joint!, travel: 90 } }, pad],
  });
  expect(readingAt(bodies[0]!, 1)).toEqual({ position: -90, velocity: 0, acceleration: 0 });
  expect(loadAt(bodies[1]!, 1, 10)?.transferred[1]).toBe(0);
  expect(scanMotion(bodies, 2).pairs).toEqual([]);
});

it('shares simultaneous impacts and sustained force between equivalent fixed supports in either order', () => {
  const bridge: ModelPart = { ...mass, size: [200, 100, 100], position: [0, 300, 0] };
  const left: ModelPart = { ...pad, size: [50, 100, 100], position: [-75, -50, 0] };
  const right: ModelPart = { ...left, id: 'right', position: [75, -50, 0] };
  for (const parts of [
    [bridge, left, right],
    [right, bridge, left],
  ]) {
    const solids = sceneSolids({ ...scene, restitution: 0, parts });
    for (const support of solids.filter((s) => !s.part.joint)) {
      expect(loadAt(support, 1, 10)!.transferred[1]).toBeCloseTo(-78.5, 8);
      expect(support.impact!.events[0]!.impulse).toBeCloseTo(-7.85 * Math.sqrt(5), 8);
    }
    const slider = solids.find((s) => s.part.joint)!;
    expect(slider.impact?.events).toHaveLength(2);
    expect(loadAt(slider, 1, 10)!.transferred[1]).toBeCloseTo(157, 8);
  }
});

it('resolves impacts that round a single ulp beyond a seek time or cycle endpoint', () => {
  for (const period of [0.24, 1]) {
    const parts: ModelPart[] = [
      { ...mass, position: [0, 332.528, 0], joint: { ...mass.joint!, period } },
      pad,
    ];
    const bodies = sceneSolids({ ...scene, parts, restitution: 0, gravity: 9.81 });
    expect(bodies[0]!.impact?.events[0]?.seconds).toBeCloseTo(0.24, 14);
    expect(readingAt(bodies[0]!, 0.24)!.velocity).toBe(0);
    expect(loadAt(bodies[1]!, 0.24, 9.81)!.transferred[1]).toBeCloseTo(-7.85 * 9.81, 7);
  }
});

it('resolves the steady forces in a column of eight identical sliders', () => {
  const column = Array.from({ length: 8 }, (_, i): ModelPart => ({
    ...mass,
    id: 'mass-' + i,
    position: [0, 50 + 100 * i, 0],
  }));
  const solids = sceneSolids({ ...scene, parts: [pad, ...column] });
  expect(contactsAt(solids, 1).incomplete).toBe(false);
  expect(loadAt(solids[0]!, 1, 10)!.transferred[1]).toBeCloseTo(-628, 6);
  for (const s of solids.slice(1)) expect(readingAt(s, 1)!.velocity).toBeCloseTo(0, 7);
});
