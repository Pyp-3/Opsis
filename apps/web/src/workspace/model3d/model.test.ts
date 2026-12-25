import { it, expect } from 'vitest';
import {
  BoardDocumentSchema,
  createEmptyBoard,
  duplicateBoardPage,
  boardPage,
  readerBoard,
  updateBoardPage,
  ModelSceneSchema,
  modelPart,
} from '@opsis/schema';
import { bounds, buildSolids, dot, normal, primitive, subtract } from './geometry';
import { homeView, renderModel } from './project';
import { withoutIllustrations } from '../model';

const box = modelPart('body', 'box', 0);
const scene = ModelSceneSchema.parse({ version: 1, parts: [box] });

it('keeps models page-local in saved documents, private links and ordinary diagram prompts', () => {
  const board = BoardDocumentSchema.parse({ ...createEmptyBoard(), model3d: scene });
  const copy = duplicateBoardPage(board, null, 'model-page-002', 'model-page-001');
  const hidden = updateBoardPage(copy, 'model-page-001', { hidden: true });
  expect(boardPage(hidden, 'model-page-002').model3d).toEqual(scene);
  expect(boardPage(hidden, 'model-page-002').model3d).not.toBe(board.model3d);
  expect(readerBoard(hidden).pages).toHaveLength(1);
  expect(withoutIllustrations(board).model3d).toBeUndefined();
  expect(ModelSceneSchema.safeParse({ ...scene, parts: [box, box] }).success).toBe(false);
  expect(
    ModelSceneSchema.safeParse({ ...scene, parts: [{ ...box, size: [1, 0, 2] }] }).success,
  ).toBe(false);
});

it('rotates dimensions around the center and gives all solids outward faces', () => {
  const solid = buildSolids([{ ...box, size: [40, 80, 60], rotation: [0, 0, 90] }]);
  expect(bounds(solid).center).toEqual(box.position);
  expect(bounds(solid).size[0]).toBeCloseTo(80);
  for (const shape of ['box', 'sphere', 'cylinder'] as const) {
    const part = modelPart('part', shape, 0);
    for (const face of primitive(part))
      expect(dot(normal(face), subtract(face[0], part.position))).toBeGreaterThan(0);
  }
});

it('picks the front surface regardless of paint order', () => {
  const image = { width: 100, height: 100, data: new Uint8ClampedArray(40000) } as ImageData;
  const solids = buildSolids([{ ...box, id: 'front', position: [0, 50, 125] }, box]);
  for (const items of [solids, [...solids].reverse()]) {
    const hits = renderModel(items, { ...homeView, yaw: 0, pitch: 0 }, image, null);
    expect(items[hits[5050]!]!.part.id).toBe('front');
    expect(hits[0]).toBe(-1);
  }
});

import { translateAssembly } from '@opsis/schema';
import { explode } from './geometry';
it('moves a named assembly as one edit and keeps its exploded display out of the document', () => {
  const parts = [
    { ...box, assembly: 'case' },
    { ...modelPart('top', 'box', 1), assembly: 'case' },
    modelPart('loose', 'sphere', 2),
  ];
  const moved = translateAssembly({ version: 1, parts }, 'case', [4, 2, -1]);
  expect(moved.parts.map((p) => p.position)).toEqual([
    [4, 52, -1],
    [129, 52, -1],
    [250, 50, 0],
  ]);
  const solids = buildSolids(moved.parts);
  expect(bounds(explode(solids, 1)).size[0]).toBeGreaterThan(bounds(solids).size[0]);
  expect(bounds(solids).size[0]).toBeCloseTo(346);
});
