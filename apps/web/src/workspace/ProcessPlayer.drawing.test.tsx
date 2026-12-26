// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createEmptyBoard, EMAIL_DEMO, playbackTimeline, type BoardDocument } from '@opsis/schema';
import { ProcessPlayer } from './ProcessPlayer';

vi.mock('./CanvasModel', () => ({
  CanvasModel: ({ partId }: { partId: string }) => <div>3D part {partId}</div>,
}));

function animation(times = [1, 2]): BoardDocument {
  const board = createEmptyBoard('Bounce', 'demo');
  board.drawings = [
    {
      id: 'ball',
      shape: 'ellipse',
      x: 0,
      y: 0,
      width: 20,
      height: 20,
      ink: 'ink',
      line: 'solid',
      strokeWidth: 2,
      motion: { keyframes: times.map((time) => ({ time, x: 180 * time })) },
    },
  ];
  return board;
}

function setup(board = animation()) {
  const onDrawingTime = vi.fn();
  const onBeat = vi.fn();
  const stage = document.createElement('div');
  const { unmount } = render(
    <ProcessPlayer
      board={board}
      disabled={false}
      onBeat={onBeat}
      onDrawingTime={onDrawingTime}
      stage={{ current: stage }}
      onClose={vi.fn()}
    />,
  );
  const slider = screen.getByRole<HTMLInputElement>('slider', { name: 'Process timeline' });
  return { onDrawingTime, onBeat, slider, stage, unmount };
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('seeks within a drawing step and resumes from that sample after pause and speed changes', () => {
  const { onDrawingTime, slider, unmount } = setup();
  expect(onDrawingTime).toHaveBeenLastCalledWith(0);
  expect(slider.step).toBe('0.01');
  expect(slider.max).toBe('2');
  click('Play');
  advance(160);
  fireEvent.change(slider, { target: { value: '0.42' } });
  advance(400);
  expect(onDrawingTime).toHaveBeenLastCalledWith(0.42);
  expect(slider.getAttribute('aria-valuetext')).toContain('0.42 s');
  click('Play');
  advance(160);
  click('Pause');
  advance(400);
  expect(Number(slider.value)).toBeCloseTo(0.58);
  click('Play');
  fireEvent.change(screen.getByLabelText('Playback speed'), { target: { value: '2' } });
  advance(160);
  expect(Number(slider.value)).toBeCloseTo(0.9);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  advance(800);
  expect(Number(slider.value)).toBeCloseTo(0.9);
  expect(screen.getByRole('button', { name: 'Play' })).toBeDefined();
  expect(onDrawingTime).not.toHaveBeenCalledWith(null);
  unmount();
  expect(onDrawingTime).toHaveBeenLastCalledWith(null);
});

it('follows elapsed time across sub-frame stops and replays from zero without clearing the pose', () => {
  const board = animation([0.01, 0.02, 0.03, 0.25, 0.5]);
  const { onDrawingTime, slider, onBeat } = setup(board);
  expect(slider.max).toBe('0.5');
  click('Play');
  advance(160);
  expect(onDrawingTime).toHaveBeenLastCalledWith(0.16);
  expect(onBeat).toHaveBeenLastCalledWith(playbackTimeline(board), 3);
  advance(352);
  expect(onDrawingTime).toHaveBeenLastCalledWith(0.5);
  click('Replay');
  expect(onDrawingTime).toHaveBeenLastCalledWith(0);
  advance(160);
  expect(onDrawingTime).toHaveBeenLastCalledWith(0.16);
  expect(onDrawingTime).not.toHaveBeenCalledWith(null);
});

it('steps out of the animation into graph steps and seeks to a decimal mark after the graph', () => {
  const board = { ...animation([0.3, 1.5]), ...EMAIL_DEMO };
  const beats = playbackTimeline(board);
  const first = beats.findIndex((beat) => beat.scene?.drawing);
  const { onDrawingTime, slider, onBeat } = setup(board);
  expect(first).toBeGreaterThan(0);
  expect(onDrawingTime).not.toHaveBeenCalled();
  fireEvent.change(slider, { target: { value: String(first + 0.3) } });
  expect(onBeat).toHaveBeenLastCalledWith(beats, first + 1);
  expect(onDrawingTime).toHaveBeenLastCalledWith(0.3);
  click('Previous step');
  expect(onDrawingTime).toHaveBeenLastCalledWith(0);
  fireEvent.keyDown(slider, { key: 'ArrowLeft' });
  expect(onDrawingTime).toHaveBeenLastCalledWith(null);
  expect(onBeat).toHaveBeenLastCalledWith(beats, first - 1);
  fireEvent.keyDown(slider, { key: 'ArrowRight' });
  expect(onDrawingTime).toHaveBeenLastCalledWith(0);
});

it('keeps the 3D stage clear until leaving the drawing, and restores the selected pose on return', () => {
  const board = animation([0.25, 1.5]);
  board.model3d = {
    version: 1,
    parts: [
      {
        id: 'base',
        name: 'Base',
        shape: 'box',
        size: [20, 20, 20],
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        color: '#123456',
      },
    ],
  };
  const { onDrawingTime, slider, stage } = setup(board);
  expect(stage.childElementCount).toBe(0);
  fireEvent.change(slider, { target: { value: '1.25' } });
  expect(onDrawingTime).toHaveBeenLastCalledWith(1.25);
  click('Next step');
  expect(onDrawingTime).toHaveBeenLastCalledWith(1.5);
  expect(stage.childElementCount).toBe(0);
  click('Next step');
  expect(onDrawingTime).toHaveBeenLastCalledWith(null);
  expect(stage.textContent).toBe('3D part base');
  click('Previous step');
  expect(stage.childElementCount).toBe(0);
  expect(onDrawingTime).toHaveBeenLastCalledWith(1.5);
  fireEvent.keyDown(document.body, { key: 'Home' });
  expect(onDrawingTime).toHaveBeenLastCalledWith(0);
});
