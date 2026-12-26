import { loadAt, sceneSolids } from './loads';
import { expect, it } from 'vitest';
import { modelPart, type ModelPart, type Vector3 } from '@opsis/schema';
import { deform, deformationAt } from './elasticity';
import { properties } from './engineering';
import { bounds, explode } from './geometry';
import { buildSolids } from './solids';

const zero: Vector3 = [0, 0, 0];
const beam: ModelPart = {
  ...modelPart('beam', 'box', 0),
  material: 'steel',
  position: zero,
  size: [1000, 20, 10],
  elasticity: { axis: 'X', fixed: 'negative', modulus: 200 },
};
const solid = (changes: Partial<ModelPart> = {}) => buildSolids([{ ...beam, ...changes }])[0]!;
const applied = (force: Vector3) => ({ force, offset: zero });

it('superposes applied and transferred load, with signed axial strain referenced to the fixed face', () => {
  const positive = solid({ load: applied([1800, 0, 0]) });
  const negative = solid({
    load: applied([1800, 0, 0]),
    elasticity: { axis: 'X', fixed: 'positive', modulus: 200 },
  });
  const force: Vector3 = [200, 0, 0];
  for (const [body, sign] of [
    [positive, 1],
    [negative, -1],
  ] as const) {
    const estimate = deformationAt(body, 0, force)!;
    expect(estimate.valid).toBe(true);
    expect(estimate.stress).toBeCloseTo(10, 10);
    expect(estimate.strain).toBeCloseTo(sign * 0.00005, 10);
    expect(estimate.displacement[0]).toBeCloseTo(0.05, 10);
    const view = bounds([deform(body, 0, force, 10)]);
    expect(view.size[0]).toBeCloseTo(1000 + sign * 0.5, 8);
    expect(view.center[0]).toBeCloseTo(0.25, 8);
  }
});

it('bends in both transverse directions about the correct rectangular inertias', () => {
  // 20 mm deep and 10 mm wide. I = 6666.67 mm^4 in Y, 1666.67 in Z.
  const body = solid({ load: applied([200, -4, 1]) });
  const estimate = deformationAt(body, 0, zero)!;
  expect(estimate.displacement[0]).toBeCloseTo(0.005, 9);
  expect(estimate.displacement[1]).toBeCloseTo(-1, 9);
  expect(estimate.displacement[2]).toBeCloseTo(1, 9);
  expect(estimate.stress).toBeCloseTo(1 + 6 + 3, 9);
  expect(estimate.strain).toBeCloseTo(0.000005, 10);
  expect(estimate.valid).toBe(true);
});

it('uses distributed self-weight and detects the interior peak when the tip opposes gravity', () => {
  const weight = 1.57 * 10;
  const vertical = solid({
    size: [20, 1000, 10],
    elasticity: { axis: 'Y', fixed: 'positive', modulus: 200 },
  });
  const hanging = deformationAt(vertical, 10, zero)!;
  expect(hanging.strain).toBeCloseTo(weight / (200 * 200000), 12);
  expect(hanging.displacement[1]).toBeCloseTo((-weight * 1000) / (2 * 200 * 200000), 12);
  const horizontal = solid();
  const flexural = (200000 * 10 * 20 ** 3) / 12;
  expect(deformationAt(horizontal, 10, zero)!.displacement[1]).toBeCloseTo(
    (-weight * 1000 ** 3) / (8 * flexural),
    9,
  );
  // The root moment is zero, but at midspan it is WL/8.
  expect(deformationAt(horizontal, 10, [0, weight / 2, 0])!.stress).toBeCloseTo(
    (((weight * 1000) / 8) * 6) / (10 * 20 ** 2),
    9,
  );
});

it('uses the linked length, modulus and actual support location when exploded', () => {
  const source = { ...beam, id: 'source', size: [400, 50, 500] as Vector3 };
  const bar = solid({
    size: [20, 10, 500],
    elasticity: { axis: 'Z', fixed: 'negative', modulus: 100 },
  });
  const linked = { ...bar.part, link: { source: 'source', axis: 'Z' as const, ratio: 2 } };
  const [body] = explode(buildSolids([linked, source]), 0.75);
  expect(deformationAt(body!, 0, [0, 0, 200])!.displacement[2]).toBeCloseTo(0.01, 9);
  const view = bounds([deform(body!, 0, [0, 0, 200], 100)]);
  expect(view.center[2]).toBeCloseTo(body!.part.position[2] + 0.5, 9);
  expect(view.size[2]).toBeCloseTo(1001, 9);
});

it('renders the cantilever curve with the clamp fixed, tangent cross sections and a closed outward mesh', () => {
  const body = solid({ load: applied([0, -4, 0]) });
  const original = structuredClone(body);
  const view = deform(body, 0, zero, 10);
  expect(view.faces.flat()).toContainEqual([-500, -10, -5]);
  // The tip falls by 10 mm at 10×, with a section slope of −0.015.
  expect(view.faces.flat()).toContainEqual([500.15, 0, 5]);
  expect(
    view.faces
      .flat()
      .some(([x, y]) => Math.abs(x) < 1 && Math.abs(y - (10 - (10 * 5) / 16)) < 1e-8),
  ).toBe(true);
  expect(properties(view).volume).toBeCloseTo(200000, -2);
  const edges = new Set<string>();
  for (const face of view.faces)
    for (const [i, point] of face.entries()) edges.add(point + '→' + face[(i + 1) % 3]);
  expect(edges.size).toBe(view.faces.length * 3);
  for (const edge of edges) expect(edges.has(edge.split('→').reverse().join('→'))).toBe(true);
  expect(body).toEqual(original);
});

it('leaves unsupported and excessive loads undeformed, and bounds preview magnification', () => {
  const plain = solid({ elasticity: undefined });
  expect(deformationAt(plain, 0, zero)).toBeNull();
  expect(deform(plain, 10, zero, 1)).toBe(plain);
  expect(deformationAt(solid({ material: undefined }), 10, zero)).toBeNull();
  const body = solid();
  for (const force of [
    [0, 400, 0],
    [800000, 0, 0],
  ] as Vector3[]) {
    expect(deformationAt(body, 0, force)?.valid).toBe(false);
    expect(deform(body, 0, force, 1)).toBe(body);
  }
  const force: Vector3 = [0, -4, 0];
  const view = bounds([deform(body, 0, force, 1e9)]);
  expect(view.size[1]).toBeLessThan(400);
  expect(deform(body, 0, force, 0)).toBe(body);
});
it('reports support reactions about the clamp under the same end loads as bending', () => {
  const appliedBeam = solid({ load: applied([0, -4, 0]) });
  expect(loadAt(appliedBeam, 0, 0)!.moment[2]).toBeCloseTo(4, 8);
  const base: ModelPart = { ...beam, position: [0, -10, 0] };
  const moving: ModelPart = {
    ...modelPart('cube', 'box', 1),
    position: [450, 50, 0],
    material: 'steel',
    joint: { kind: 'slider', axis: 'Y', period: 2, pivot: zero, travel: 500, responsive: true },
  };
  const [support] = sceneSolids({ version: 1, parts: [base, moving], gravity: 10, restitution: 0 });
  const r = loadAt(support!, 1, 10)!;
  expect(r.moment[2]).toBeCloseTo(78.5 + 15.7 / 2, 7);
  expect(r.transferred[1]).toBeCloseTo(-78.5, 7);
});
