import { expect, it } from 'vitest';
import { modelPart, type ModelPart, type Vector3 } from '@opsis/schema';
import { buildSolids } from './solids';
import { readCAD, writeSTL } from './cad';
import { contactsAt, scanMotion } from './collision';
import { sceneSolids } from './loads';
const box: ModelPart = { ...modelPart('body', 'box', 0), position: [0, 0, 0] };
const other: ModelPart = { ...box, id: 'other' };
const state = (a: ModelPart, b: ModelPart) => contactsAt(buildSolids([a, b]), 0).pairs[0]?.state;
it('distinguishes contact, face penetration, strict containment, coincidence and disjoint rotated boxes', () => {
  for (const position of [
    [100, 0, 0],
    [100, 100, 0],
    [100, 100, 100],
  ] as Vector3[])
    expect(state(box, { ...other, position })).toBe('contact');
  expect(state(box, { ...other, position: [99.99, 0, 0] })).toBe('overlap');
  expect(state(box, other)).toBe('overlap');
  expect(state(box, { ...other, size: [1, 1, 1] })).toBe('overlap');
  const strip: ModelPart = { ...box, size: [100, 1, 1], rotation: [0, 0, 45] };
  expect(state(strip, { ...strip, id: 'b', position: [1, -1, 0] })).toBeUndefined();
  expect(state(strip, { ...strip, id: 'b', rotation: [0, 0, -45] })).toBe('overlap');
});
it('checks the curved surfaces and interior of a bore, excluding the cutting tool', () => {
  const tube: ModelPart = {
    ...box,
    shape: 'cylinder',
    operation: { kind: 'subtract', tool: 'drill' },
  };
  const drill: ModelPart = { ...other, id: 'drill', shape: 'cylinder', size: [20, 130, 20] };
  const check = (diameter: number) =>
    contactsAt(
      buildSolids([tube, drill, { ...drill, id: 'shaft', size: [diameter, 140, diameter] }]),
      0,
    );
  expect(check(19).pairs).toEqual([]);
  expect(check(20).pairs).toEqual([{ a: 'body', b: 'shaft', state: 'contact' }]);
  expect(check(21).pairs).toEqual([{ a: 'body', b: 'shaft', state: 'overlap' }]);
  const imported = readCAD(writeSTL(buildSolids([tube, drill])), 'tube.stl', 'local');
  expect(state(imported, { ...other, size: [2, 2, 2] })).toBeUndefined();
  expect(state(imported, { ...other, size: [2, 2, 2], position: [30, 0, 0] })).toBe('overlap');
});
it('detects external tangency to a sphere and rejects empty corners of its bounds', () => {
  expect(state({ ...box, shape: 'sphere' }, { ...other, position: [100, 0, 0] })).toBe('contact');
  expect(state({ ...box, shape: 'sphere' }, { ...other, position: [95, 95, 0] })).toBeUndefined();
});
it('finds a thin crossing between frames and skips a near miss outside the stroke', () => {
  const slider: ModelPart = {
    ...box,
    size: [0.01, 1, 1],
    joint: { kind: 'slider', period: 1, travel: 1000, pivot: [0, 0, 0], axis: 'X' },
  };
  const stop: ModelPart = { ...other, position: [127.567, 0, 0], size: [0.01, 2, 2] };
  const motion = buildSolids([slider, stop]);
  const hit = scanMotion(motion, 1);
  expect(hit.pairs).toHaveLength(1);
  expect(hit.pairs[0]!.seconds).toBeCloseTo(Math.acos(1 - (2 * 127.557) / 1000) / (2 * Math.PI), 6);
  expect(contactsAt(motion, hit.pairs[0]!.seconds).pairs).toHaveLength(1);
  expect(scanMotion(buildSolids([slider, { ...stop, position: [127, 2, 0] }]), 1).pairs).toEqual(
    [],
  );
});
it('reports first contact on the actual gravity-driven path and a rotating hinge', () => {
  const slider: ModelPart = {
    ...box,
    material: 'steel',
    joint: {
      kind: 'slider',
      period: 1,
      travel: 500,
      pivot: [0, 0, 0],
      axis: 'Y',
      responsive: true,
    },
  };
  const scene = sceneSolids({
    version: 1,
    gravity: 10,
    parts: [slider, { ...other, position: [0, -300, 0] }],
  });
  expect(scanMotion(scene, 1).pairs[0]!.seconds).toBeCloseTo(0.2, 6);
  expect(scanMotion(scene, 1).pairs[0]!.state).toBe('contact');
  const hinge: ModelPart = {
    ...box,
    size: [100, 2, 2],
    joint: { kind: 'hinge', period: 2, travel: 90, pivot: [-50, 0, 0], axis: 'Z' },
  };
  const pin: ModelPart = { ...other, size: [3, 3, 3], position: [0, 50, 0] };
  const turn = buildSolids([hinge, pin]);
  expect(contactsAt(turn, 0).pairs).toHaveLength(0);
  expect(contactsAt(turn, 0.5).pairs[0]?.state).toBe('overlap');
  expect(scanMotion(turn, 2).pairs[0]!.seconds).toBeLessThan(0.5);
  expect(scanMotion(turn, 2, 1).incomplete).toBe(true);
});
it('keeps a matching round shaft in contact as the bored wheel turns between angular samples', () => {
  const wheel: ModelPart = {
    ...box,
    shape: 'cylinder',
    operation: { kind: 'subtract', tool: 'drill' },
    joint: { kind: 'motor', pivot: [0, 0, 0], axis: 'Y', period: 1, travel: 360 },
  };
  const drill: ModelPart = { ...other, id: 'drill', shape: 'cylinder', size: [20, 120, 20] };
  const body = buildSolids([wheel, drill, { ...drill, id: 'shaft' }]);
  expect(contactsAt(body, 0.013).pairs[0]?.state).toBe('contact');
});
it('finds exact tangency of two round spheres away from the faceted meridians', () => {
  const p = 100 / Math.sqrt(3);
  expect(
    state({ ...box, shape: 'sphere' }, { ...other, shape: 'sphere', position: [p, p, p] }),
  ).toBe('contact');
});

it('recognizes sphere tangency to a sloped face and round cylinder between tessellation samples', () => {
  const sphere: ModelPart = { ...box, shape: 'sphere' };
  const angle = (17 * Math.PI) / 180;
  const position: Vector3 = [100 * Math.cos(angle), 100 * Math.sin(angle), 0];
  const plate: ModelPart = { ...other, rotation: [0, 0, 17], position };
  expect(state(sphere, plate)).toBe('contact');
  expect(state({ ...plate, size: [100.001, 100, 100] }, sphere)).toBe('overlap');
  expect(state(sphere, { ...plate, size: [99.999, 100, 100] })).toBeUndefined();
  const cylinder: ModelPart = {
    ...other,
    shape: 'cylinder',
    position: [position[0], 0, position[1]],
  };
  expect(state(cylinder, sphere)).toBe('contact');
  expect(state(sphere, { ...other, size: [1000, 1000, 1000] })).toBe('overlap');
});
