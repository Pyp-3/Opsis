import { describe, expect, it } from 'vitest';
import { DrawingMotionSchema, drawingPose, type DrawingMotion } from './drawing-motion';
import {
  BoardDocumentSchema,
  boardOutputSchemaFor,
  createEmptyBoard,
  playbackTimeline,
  type BoardDrawing,
} from './index';

const ball: BoardDrawing = {
  id: 'ball',
  shape: 'ellipse',
  x: 0,
  y: 0,
  width: 20,
  height: 20,
  ink: 'ink',
  line: 'solid',
  strokeWidth: 2,
  motion: {
    keyframes: [
      { time: 1, x: 180, y: 200 },
      { time: 2, x: 360, y: 0 },
    ],
  },
};
describe('drawing motion', () => {
  it('interpolates unwrapped turns and relative poses from rest and holds old fields', () => {
    const track: DrawingMotion = {
      keyframes: [
        { time: 1, x: 20, rotation: 720, opacity: 0.5, scale: 3 },
        { time: 3, y: 40, easing: 'smooth' },
        { time: 5, opacity: 0, easing: 'hold' },
      ],
    };
    expect(drawingPose(track, 0)).toEqual({ x: 0, y: 0, rotation: 0, scale: 1, opacity: 1 });
    expect(drawingPose(track, 0.5)).toEqual({
      x: 10,
      y: 0,
      rotation: 360,
      scale: 2,
      opacity: 0.75,
    });
    expect(drawingPose(track, 1.5)).toEqual({
      x: 20,
      y: 6.25,
      rotation: 720,
      scale: 3,
      opacity: 0.5,
    });
    expect(drawingPose(track, 4.99).opacity).toBe(0.5);
    expect(drawingPose(track, 5).opacity).toBe(0);
    expect(drawingPose(track, 12)).toEqual(drawingPose(track, 5));
    expect(
      drawingPose(
        {
          keyframes: [
            { time: 0, x: 30 },
            { time: 1, x: 70 },
          ],
        },
        0.5,
      ).x,
    ).toBe(50);
  });
  it('rejects unbounded or ambiguous tracks at the document boundary', () => {
    for (const keyframes of [
      [],
      [{ time: 0 }],
      [{ time: 121 }],
      [{ time: -1 }],
      [{ time: 2 }, { time: 2 }],
      [{ time: 3 }, { time: 1 }],
      [{ time: 3, scale: 0 }],
      [{ time: 2, x: Infinity }],
      [{ time: 1, opacity: -1 }],
      [{ time: 1, script: 'run' }],
      Array.from({ length: 33 }, (_, time) => ({ time })),
    ])
      expect(DrawingMotionSchema.safeParse({ keyframes }).success).toBe(false);
  });
  it('persists a synchronized animation across visible layers without inventing a graph or a guided tour', () => {
    const board = BoardDocumentSchema.parse({
      ...createEmptyBoard('Animated', 'demo'),
      drawingLayers: [{ id: 'hidden', name: 'Back', hidden: true }],
      drawings: [
        ball,
        { ...ball, id: 'two', motion: { keyframes: [{ time: 0.5, y: 5 }] } },
        { ...ball, id: 'three', layerId: 'hidden', motion: { keyframes: [{ time: 7, y: 5 }] } },
      ],
    });
    const reloaded = BoardDocumentSchema.parse(JSON.parse(JSON.stringify(board)));
    expect(reloaded.drawings?.[0]).toEqual(ball);
    const beats = playbackTimeline(reloaded);
    expect(beats.map((b) => b.scene)).toEqual([
      { drawing: true, from: 0, to: 0.5 },
      { drawing: true, from: 0.5, to: 1 },
      { drawing: true, from: 1, to: 2 },
      { drawing: true, from: 2 },
    ]);
    expect(beats.every((b) => !b.nodeId && !b.edgeId)).toBe(true);
    expect(
      playbackTimeline({ ...board, drawings: [{ ...ball, motion: undefined }] })[1]?.drawingIds,
    ).toEqual(['ball']);
  });
  it('bounds the step count while retaining the last pose', () => {
    const drawings = Array.from({ length: 80 }, (_, i) => ({
      ...ball,
      id: 'mark' + i,
      motion: { keyframes: [{ time: i + 1, x: i }] },
    }));
    const beats = playbackTimeline({ ...createEmptyBoard('Motion', 'demo'), drawings });
    expect(beats).toHaveLength(33);
    expect(beats.at(-1)?.scene).toEqual({ drawing: true, from: 80 });
  });
  it('shares the motion schema across drawing edits and keeps other prompts small', () => {
    for (const pages of [true, false]) {
      const options = { pages, focus: true, sketch: true };
      expect(boardOutputSchemaFor(options)).not.toContain('"keyframes"');
      const schema = JSON.parse(boardOutputSchemaFor({ ...options, motion: true }));
      expect(schema.$defs.drawing.properties.motion.properties.keyframes.maxItems).toBe(32);
      for (const list of [
        schema.properties.drawings,
        schema.properties.sketchEdits.properties.put,
        schema.properties.focusEdits.properties.update,
      ])
        expect(list.items.$ref).toBe('#/$defs/drawing');
    }
  });
});
