import { expect, it } from 'vitest';
import { modelPart, resolvedSize, type ModelScene } from './model-scene';
import { proposeModel } from './model-edits';

const base = { ...modelPart('base', 'box', 0), assembly: 'Frame', material: 'steel' as const };
const bore = {
  ...modelPart('bore', 'cylinder', 1),
  assembly: 'Frame',
  link: { source: 'base', axis: 'X' as const, ratio: 0.5 },
};
const scene: ModelScene = { version: 1, parts: [base, bore] };
const edit = { reply: 'Updated', remove: [], upsert: [] };
const joint = { kind: 'hinge', axis: 'Y', travel: 90, pivot: [0, 0, 0], period: 2 };

it('resolves forward references and translates a whole cut assembly in a single proposal', () => {
  const { scene: next, actions } = proposeModel(
    { version: 1, parts: [] },
    {
      ...edit,
      upsert: [
        {
          ...base,
          shape: 'extrusion',
          profile: [
            [0, 0],
            [1, 0],
            [1, 1],
          ],
          operation: { kind: 'intersect', tool: bore.id },
          joint,
        },
        bore,
      ],
      moves: [{ assembly: 'Frame', delta: [10, 0, 0] }],
      actions: {
        inspect: { assembly: 'Frame' },
        exports: ['dxf', 'stl', 'csv', 'glb'],
        simulateAt: 2,
      },
    },
  );
  expect(next.parts[0]).toMatchObject({
    position: [10, 50, 0],
    joint,
    operation: { kind: 'intersect', tool: bore.id },
  });
  expect(next.parts[1]?.position).toEqual([135, 50, 0]);
  expect(resolvedSize(next.parts[1]!, next.parts)).toEqual([50, 100, 100]);
  expect(actions?.simulateAt).toBe(2);
  expect(base.position).toEqual([0, 50, 0]);
});

it('preserves unspecified features, freezes released dimensions and detaches deleted tools', () => {
  const { scene: cut } = proposeModel(scene, {
    ...edit,
    upsert: [{ id: 'base', joint, operation: { kind: 'subtract', tool: 'bore' } }],
  });
  const { scene: released } = proposeModel(cut, {
    ...edit,
    upsert: [
      { id: 'base', clear: ['joint', 'material'] },
      { id: 'bore', clear: ['link'] },
    ],
  });
  expect(released.parts[0]?.operation?.tool).toBe('bore');
  expect(released.parts[0]?.material).toBeUndefined();
  expect(released.parts[0]?.joint).toBeUndefined();
  expect(released.parts[1]?.size[0]).toBe(50);
  expect(released.parts[1]?.link).toBeUndefined();
  expect(proposeModel(cut, { ...edit, remove: ['bore'] }).scene.parts).toEqual([
    { ...base, joint },
  ]);
  const [orphan] = proposeModel(scene, { ...edit, remove: ['base'] }).scene.parts;
  expect(orphan?.link).toBeUndefined();
  expect(orphan?.size[0]).toBe(50);
});

it.each([
  { remove: ['base'], upsert: [base] },
  { upsert: [{ id: 'unknown', color: '#124578' }] },
  {
    upsert: [
      {
        id: 'base',
        shape: 'extrusion',
        profile: [
          [0, 0],
          [1, 1],
          [1, 0],
        ],
      },
    ],
  },
  { upsert: [{ id: 'base', link: { source: 'bore', ratio: 1, axis: 'X' } }] },
  {
    upsert: [
      { id: 'base', operation: { kind: 'subtract', tool: 'bore' } },
      { id: 'bore', joint },
    ],
  },
  { upsert: [{ id: 'base', material: 'PLA', clear: ['material'] }] },
  { upsert: [{ id: 'base', mesh: { faces: [] } }] },
  { moves: [{ assembly: 'Missing', delta: [10, 0, 0] }] },
  { moves: [{ assembly: 'Frame', delta: [100000, 0, 0] }] },
  { actions: { simulateAt: 1 } },
  { upsert: [{ id: 'base', joint }], actions: { simulateAt: 2.1 } },
  { actions: { inspect: { distanceTo: 'bore' } } },
  { actions: { inspect: { part: 'unknown' } } },
  {
    upsert: [{ id: 'base', operation: { kind: 'subtract', tool: 'bore' } }],
    actions: { inspect: { part: 'bore' } },
  },
  { actions: { exports: ['step'] } },
  { actions: { exports: ['stl'], path: 'model.stl' } },
])('refuses invalid batches without mutating the supplied scene %#', (invalid) => {
  const before = JSON.stringify(scene);
  expect(() => proposeModel(scene, { ...edit, ...invalid })).toThrow();
  expect(JSON.stringify(scene)).toBe(before);
});

it('retains the chosen wireframe view while editing a solid', () => {
  const viewed = proposeModel(scene, { ...edit, wireframe: true }).scene;
  expect(
    proposeModel(viewed, { ...edit, upsert: [{ id: 'base', name: 'Support' }] }).scene.wireframe,
  ).toBe(true);
  expect(proposeModel(viewed, { ...edit, wireframe: false }).scene.wireframe).toBe(false);
});

it('applies a reviewed force, gravity and load response without changing the saved input', () => {
  const falling = { ...joint, kind: 'slider', axis: 'Y', responsive: true };
  const load = { force: [0, -20, 0], offset: [10, 0, 0] };
  const result = proposeModel(scene, {
    ...edit,
    gravity: 1.62,
    upsert: [{ id: base.id, load, joint: falling }],
    actions: { analyze: true, simulateAt: 0.25 },
  });
  expect(result.scene.gravity).toBe(1.62);
  expect(result.scene.parts[0]).toMatchObject({ load, joint: falling });
  expect(result.actions?.analyze).toBe(true);
  expect(scene.parts[0]?.load).toBeUndefined();
  expect(
    proposeModel(result.scene, { ...edit, upsert: [{ id: base.id, clear: ['load', 'joint'] }] })
      .scene.parts[0],
  ).toEqual(base);
});
it('rejects unbounded loads, hidden tools, unsupported response and analysis without solids', () => {
  const load = { force: [10, 0, 0], offset: [0, 0, 0] };
  for (const invalid of [
    { gravity: -1 },
    { gravity: Infinity },
    { upsert: [{ id: base.id, load: { ...load, force: [Infinity, 0, 0] } }] },
    { upsert: [{ id: base.id, load: { ...load, offset: [0, 0, 100001] } }] },
    {
      upsert: [
        { id: base.id, operation: { kind: 'subtract', tool: bore.id } },
        { id: bore.id, load },
      ],
    },
    { upsert: [{ id: base.id, joint: { ...joint, responsive: true } }] },
    { upsert: [{ id: bore.id, joint: { ...joint, kind: 'spring', responsive: true } }] },
    { remove: [base.id, bore.id], town: { rows: 3 }, actions: { analyze: true } },
  ])
    expect(() => proposeModel(scene, { ...edit, ...invalid })).toThrow();
});

it('reviews an elastic support and a restitution setting and clears each independently', () => {
  const support = { ...base, position: [0, -50, 0] };
  const moving = { ...base, id: 'mass', joint: { ...joint, kind: 'slider', responsive: true } };
  const elasticity = { axis: 'Y', modulus: 69, fixed: 'negative' };
  const initial = proposeModel(
    { version: 1, parts: [] },
    { ...edit, restitution: 0, upsert: [{ ...support, elasticity }, moving] },
  ).scene;
  expect(initial.restitution).toBe(0);
  expect(initial.parts[0]?.elasticity).toEqual(elasticity);
  const next = proposeModel(initial, { ...edit, restitution: 0.65 }).scene;
  expect(next.restitution).toBe(0.65);
  expect(proposeModel(next, { ...edit, disableImpacts: true }).scene.restitution).toBeUndefined();
  expect(
    proposeModel(next, { ...edit, upsert: [{ id: base.id, clear: ['elasticity'] }] }).scene.parts[0]
      ?.elasticity,
  ).toBeUndefined();
  expect(initial.parts[0]?.elasticity).toEqual(elasticity);
});
it('rejects impossible impact or deformation proposals and conflicting contact settings', () => {
  const block = { ...base, id: 'mass', joint: { ...joint, kind: 'slider', responsive: true } };
  const pad = { ...base, position: [0, -50, 0] };
  const elasticity = { axis: 'X', modulus: 69, fixed: 'negative' };
  for (const invalid of [
    { restitution: -0.5 },
    { restitution: 1.1 },
    { disableImpacts: true },
    { upsert: [base, block] },
    { upsert: [pad, { ...block, rotation: [0, 0, 10] }] },
    { upsert: [pad, { ...block, shape: 'sphere', size: [100, 100, 90] }] },
    { upsert: [pad, { ...block, joint: { ...block.joint, kind: 'spring' } }] },
    { upsert: [pad, { ...block, joint: { ...block.joint, responsive: false } }] },
    {
      upsert: [
        pad,
        block,
        { ...block, id: 'other', position: [140, 0, 0], joint: { ...block.joint, axis: 'X' } },
      ],
    },
    { upsert: [{ ...pad, elasticity: { ...elasticity, modulus: 0 } }, block] },
    { upsert: [pad, { ...block, elasticity }] },
    { upsert: [{ ...pad, elasticity, material: undefined }, block] },
  ])
    expect(() =>
      proposeModel(
        { version: 1, parts: [] },
        { ...edit, restitution: 0.5, upsert: [pad, block], ...invalid },
      ),
    ).toThrow();
});
