import { expect, it } from 'vitest';
import { modelPart, proposeModel, type ModelScene } from '@opsis/schema';
import { exampleEdits } from './model-examples';

const part = { ...modelPart('arm', 'box', 0), material: 'steel' as const };
const base: ModelScene = { version: 1, parts: [part] };
function demo(prompt: string, scene: ModelScene = base) {
  return proposeModel(scene, exampleEdits(prompt, { scene, selected: part.id }));
}

it.each(['hinge', 'spring', 'motor', 'slider'])(
  'samples a %s and releases the joint without deleting its part',
  (kind) => {
    const result = demo('Add a ' + kind + ' and simulate at 0.5 s');
    expect(result.scene.parts[0]?.joint?.kind).toBe(kind);
    expect(result.actions?.simulateAt).toBe(0.5);
    expect(demo('Remove the joint', result.scene).scene).toEqual(base);
  },
);

it('can clear material without removing the part or modifying it for a measurement', () => {
  const unassigned = demo('Remove material').scene;
  expect(unassigned.parts[0]?.id).toBe('arm');
  expect(unassigned.parts[0]?.material).toBeUndefined();
  expect(demo('Show the steel plate mass', unassigned).scene).toEqual(unassigned);
});

it('can intersect two parts and release the tool independently', () => {
  const other = {
    ...modelPart('block', 'box', 1),
    position: [50, 50, 0] as [number, number, number],
  };
  const scene = { ...base, parts: [part, other] };
  const cut = demo('Intersect', scene).scene;
  expect(cut.parts[0]?.operation).toEqual({ tool: 'block', kind: 'intersect' });
  expect(demo('Release tool', cut).scene).toEqual(scene);
});
