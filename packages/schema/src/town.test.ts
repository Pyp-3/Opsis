import { expect, it } from 'vitest';
import {
  BoardDocumentSchema,
  boardPage,
  createEmptyBoard,
  duplicateBoardPage,
  playbackTimeline,
  proposeModel,
  modelPart,
  ModelSceneSchema,
} from './index';

const scene = { version: 1 as const, parts: [] };
const edit = { reply: 'Preview the town.', upsert: [], remove: [] };

it('saves a 4096 building town as one bounded recipe, retains it across edits, and stages one simulation', () => {
  const town = proposeModel(scene, {
    ...edit,
    town: { columns: 64, rows: 64, seed: 27, vehicles: 150, packets: 4 },
    actions: { simulateAt: 8 },
  }).scene;
  expect(town.parts).toEqual([]);
  expect(JSON.stringify(town).length).toBeLessThan(400);
  const board = BoardDocumentSchema.parse({ ...createEmptyBoard(), model3d: town });
  const copy = duplicateBoardPage(board, null, 'model-page-002', 'model-page-001');
  expect(boardPage(copy, 'model-page-002').model3d).toEqual(town);
  const beats = playbackTimeline(board);
  expect(beats[0]?.scene).toEqual({});
  expect(beats.filter((b) => b.scene?.to).map((b) => b.scene?.to)).toEqual([6, 12, 18, 24]);
  const withBox = proposeModel(town, { ...edit, upsert: [modelPart('box', 'box', 0)] }).scene;
  const revised = proposeModel(withBox, { ...edit, town: { vehicles: 0 } }).scene;
  expect(revised.town).toEqual({ ...town.town, vehicles: 0 });
  const cleared = proposeModel(revised, { ...edit, removeTown: true }).scene;
  expect(cleared.town).toBeUndefined();
  expect(cleared.parts).toEqual(withBox.parts);
});
it('bounds the simulation and excludes procedural buildings from solid-only actions', () => {
  const town = proposeModel(scene, {
    ...edit,
    town: { rows: 5, columns: 5, vehicles: 0, packets: 0 },
  }).scene;
  expect(
    playbackTimeline({ ...createEmptyBoard(), model3d: town }).map((beat) => beat.title),
  ).toContain('5 × 5 town');
  for (const invalid of [
    { rows: 0 },
    { columns: 65 },
    { seed: -1 },
    { vehicles: 257 },
    { packets: 17 },
    { capacity: 0 },
    { levels: 1.5 },
    { crossings: 'bogus' },
  ]) {
    expect(
      ModelSceneSchema.safeParse({ ...town, town: { ...town.town, ...invalid } }).success,
    ).toBe(false);
    expect(() => proposeModel(town, { ...edit, town: invalid })).toThrow();
  }
  for (const actions of [{ simulateAt: 3 }, { exports: ['stl'] }, { inspect: {} }])
    expect(() => proposeModel(town, { ...edit, actions })).toThrow();
  expect(() => proposeModel(town, { ...edit, town: { levels: 3 }, removeTown: true })).toThrow();
});
