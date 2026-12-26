import { wireEdges } from './wireframe';
import { buildSolids } from './solids';
import { it, expect } from 'vitest';
import {
  dot,
  BoardDocumentSchema,
  createEmptyBoard,
  duplicateBoardPage,
  boardPage,
  readerBoard,
  updateBoardPage,
  ModelSceneSchema,
  modelPart,
} from '@opsis/schema';
import { bounds, normal, primitive, subtract } from './geometry';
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

import { removeModelPart, resolvedSize, type ModelPart } from '@opsis/schema';

it('evaluates cuts including shared faces, through holes and rotated tools with outward normals', () => {
  const volume = (parts: ModelPart[]) =>
    buildSolids(parts)[0]!.faces.reduce((sum, face) => sum + dot(normal(face), face[0]) / 6, 0);
  const tool = modelPart('tool', 'box', 0);
  const drilled: ModelPart = { ...box, operation: { kind: 'subtract', tool: 'tool' } };
  const common: ModelPart = { ...box, operation: { kind: 'intersect', tool: 'tool' } };
  expect(volume([drilled, tool])).toBeCloseTo(0);
  expect(volume([common, tool])).toBeCloseTo(1000000);
  for (const offset of [10, 50, 100, 110]) {
    const moved: ModelPart = { ...tool, position: [offset, 50, 0] };
    expect(volume([drilled, moved])).toBeCloseTo(Math.min(100, offset) * 10000);
    expect(volume([common, moved])).toBeCloseTo(Math.max(0, 100 - offset) * 10000);
  }
  expect(volume([drilled, { ...tool, size: [20, 200, 20], rotation: [0, 45, 0] }])).toBeCloseTo(
    960000,
  );
  expect(volume([drilled, { ...tool, shape: 'cylinder', size: [40, 200, 40] }])).toBeCloseTo(
    1000000 - 16 * 40000 * Math.sin(Math.PI / 16),
  );
  expect(ModelSceneSchema.safeParse({ version: 1, parts: [drilled] }).success).toBe(false);
});

it('extrudes a convex sketch, rejects crossing corners and retains the linked size on driver removal', () => {
  const part: ModelPart = {
    ...modelPart('wedge', 'extrusion', 1),
    link: { axis: 'Z', source: box.id, ratio: 2 },
  };
  const parts = [part, box];
  expect(resolvedSize(part, parts)).toEqual([100, 100, 200]);
  expect(
    buildSolids(parts)[0]!.faces.reduce((sum, f) => sum + dot(normal(f), f[0]) / 6, 0),
  ).toBeCloseTo(1000000);
  expect(removeModelPart({ version: 1, parts }, box.id).parts[0]?.size[2]).toBe(200);
  expect(
    ModelSceneSchema.safeParse({
      version: 1,
      parts: [
        box,
        {
          ...part,
          profile: [
            [0, 0],
            [1, 1],
            [0, 1],
            [1, 0],
          ],
        },
      ],
    }).success,
  ).toBe(false);
  expect(
    ModelSceneSchema.safeParse({
      version: 1,
      parts: [{ ...box, link: { axis: 'X', source: 'wedge', ratio: 1 } }, part],
    }).success,
  ).toBe(false);
});

import { displacement, pose, motionBounds, type Joint } from './motion';
it('simulates reversible strokes, eccentric rotation and spring settling on a fixed time axis', () => {
  const joint: Joint = { kind: 'hinge', axis: 'Z', period: 2, pivot: [50, 0, 0], travel: 90 };
  const solids = buildSolids([{ ...box, joint }]);
  expect(bounds(pose(solids, 1)).center[0]).toBeCloseTo(50);
  expect(bounds(pose(solids, 1)).center[1]).toBeCloseTo(0);
  expect(bounds(pose(solids, 2))).toEqual(bounds(solids));
  expect(motionBounds(solids).center[0]).toBeCloseTo(50);
  expect(displacement({ ...joint, kind: 'motor' }, 0.5).position).toBe(90);
  expect(displacement({ ...joint, kind: 'slider' }, 0.5).velocity).toBeCloseTo(45 * Math.PI);
  expect(
    bounds(pose(buildSolids([{ ...box, joint: { ...joint, kind: 'slider' } }]), 1)).center[2],
  ).toBe(90);
  const spring: Joint = { ...joint, kind: 'spring' };
  expect(displacement(spring, 0).position).toBe(0);
  expect(displacement(spring, 1).position).toBeGreaterThan(90);
  expect(displacement(spring, 10).position).toBeCloseTo(90, 0);
});

it('fits playback to a partial hinge sweep and contains every sampled pose', () => {
  for (const axis of ['X', 'Y', 'Z'] as const)
    for (const travel of [-90, 90]) {
      const joint: Joint = {
        kind: 'hinge',
        axis,
        travel,
        period: 2,
        pivot: axis === 'X' ? [0, -30, 0] : [-80, 0, 0],
      };
      const solids = buildSolids([{ ...box, joint, position: [0, 0, 0], size: [160, 60, 10] }]);
      const frame = motionBounds(solids, 'sweep');
      expect(Math.hypot(...frame.size)).toBeLessThan(Math.hypot(...motionBounds(solids).size));
      for (let i = 0; i <= 20; i++) {
        const sample = bounds(pose(solids, i / 20));
        for (const a of [0, 1, 2] as const)
          expect(
            Math.abs(sample.center[a] - frame.center[a]) + sample.size[a] / 2,
          ).toBeLessThanOrEqual(frame.size[a] / 2 + 1e-6);
      }
    }
});

it('shows twelve unique structural edges on a wireframe box, including after rotation', () => {
  for (const angle of [0, 37]) {
    const solid = buildSolids([{ ...box, rotation: [angle, angle, 0] }])[0]!;
    const edges = wireEdges(solid);
    expect(edges).toHaveLength(12);
    for (const [a, b] of edges) expect(Math.hypot(...subtract(a, b))).toBeCloseTo(100);
  }
});

it('keeps each motor on its own pivot when previewing an exploded assembly', () => {
  const wheel: ModelPart = {
    ...box,
    position: [0, 0, 0],
    joint: { kind: 'motor', axis: 'Y', pivot: [0, 0, 0], period: 1, travel: 360 },
  };
  const solids = buildSolids([wheel, { ...wheel, id: 'second' }]);
  const separated = explode(solids, 0.5);
  const rest = bounds([separated[0]!]).center;
  const spun = bounds([pose(separated, 0.25)[0]!]).center;
  expect(Math.hypot(...subtract(rest, spun))).toBeLessThan(1e-8);
  expect(solids[0]!.part.position).toEqual([0, 0, 0]);
});

it('moving a pivot along its rotation axis leaves both pose and framing unchanged', () => {
  const motor: ModelPart = {
    ...box,
    joint: { kind: 'motor', axis: 'Y', pivot: [0, 10000, 0], period: 1, travel: 360 },
  };
  const shifted = buildSolids([motor]);
  expect(bounds(pose(shifted, 0.25)).size[1]).toBeCloseTo(100);
  expect(motionBounds(shifted, 'sweep').size[1]).toBeCloseTo(100);
});

it('draws a drilled plate with no false structural edges across its planar faces', () => {
  const base: ModelPart = {
    ...box,
    size: [160, 10, 60],
    position: [0, 0, 0],
    operation: { kind: 'subtract', tool: 'bore' },
  };
  const tool: ModelPart = {
    ...modelPart('bore', 'cylinder', 0),
    position: [0, 0, 0],
    size: [10, 20, 10],
  };
  const edges = wireEdges(buildSolids([base, tool])[0]!);
  const seams = edges.filter(([a, b]) => {
    const [x, y, z] = a.map((v, i) => (v + b[i]!) / 2);
    return (
      Math.abs(Math.abs(y!) - 5) < 1e-6 &&
      Math.abs(x!) < 79.99 &&
      Math.abs(z!) < 29.99 &&
      Math.hypot(x!, z!) > 5.001
    );
  });
  expect(seams.length).toBe(0);
});
