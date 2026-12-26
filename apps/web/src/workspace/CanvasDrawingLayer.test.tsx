// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMAIL_DEMO, type BoardDocument, type BoardDrawing } from '@opsis/schema';
import type { ComponentProps } from 'react';
import { createDrawingClock, drawingMotionBounds } from './drawing-playback';
import { DrawingLayer } from './CanvasDrawingLayer';

type DrawingState = ComponentProps<typeof DrawingLayer>['drawing'];

vi.mock('@xyflow/react', () => ({
  useViewport: () => ({ x: 10, y: 20, zoom: 2 }),
  ViewportPortal: ({ children }: { children: React.ReactNode }) => children,
}));
afterEach(cleanup);

const shape: BoardDrawing = {
  id: 'visible',
  shape: 'rect',
  x: 0,
  y: 0,
  width: 40,
  height: 30,
  ink: 'ink',
  line: 'solid',
  strokeWidth: 2,
};
const board: BoardDocument = {
  ...EMAIL_DEMO,
  version: 2,
  agent: 'demo',
  positions: { sender: { x: 100, y: 200 } },
  drawingLayers: [{ id: 'hidden', name: 'Hidden', hidden: true }],
  drawings: [shape, { ...shape, id: 'hidden-shape', layerId: 'hidden' }],
};
const drawing = (overrides: Partial<DrawingState> = {}): DrawingState => ({
  board,
  selection: [],
  selected: null,
  marquee: null,
  active: true,
  draft: null,
  ...overrides,
});

describe('canvas drawing layer', () => {
  it('hides saved layers and waits for a provisional drawing’s anchor to appear', () => {
    const { container } = render(
      <DrawingLayer
        drawing={drawing()}
        provisional={[
          { ...shape, id: 'anchored-preview', anchorId: 'sender' },
          { ...shape, id: 'waiting-preview', anchorId: 'missing' },
        ]}
      />,
    );
    expect(container.querySelector('[data-drawing="visible"]')).not.toBeNull();
    expect(container.querySelector('[data-drawing="hidden-shape"]')).toBeNull();
    const preview = container.querySelector('[data-provisional-drawing="anchored-preview"]');
    expect(preview).not.toBeNull();
    expect(preview?.querySelector('rect')?.getAttribute('x')).toBe('100');
    expect(preview?.querySelector('rect')?.getAttribute('y')).toBe('200');
    expect(container.querySelector('[data-provisional-drawing="waiting-preview"]')).toBeNull();
  });

  it('renders a group handle for editable members and hides it for read-only or locked selections', () => {
    const second = { ...shape, id: 'second', x: 100 };
    const groupBoard = { ...board, drawings: [shape, second] };
    const selection = { board: groupBoard, selection: [shape, second] };
    const { container, rerender } = render(<DrawingLayer drawing={drawing(selection)} />);
    const handle = container.querySelector('[data-handle="rotate-selection"]')!;
    expect(handle.getAttribute('cx')).toBe('70');
    expect(handle.getAttribute('cy')).toBe('-12');
    expect(handle.getAttribute('r')).toBe('2.5');
    expect(container.querySelector('[data-handle="rotate"]')).toBeNull();
    rerender(<DrawingLayer drawing={drawing({ ...selection, active: false })} />);
    expect(container.querySelector('[data-handle="rotate-selection"]')).toBeNull();
    const locked = [shape, second].map((item) => ({ ...item, locked: true }));
    rerender(
      <DrawingLayer
        drawing={drawing({ board: { ...groupBoard, drawings: locked }, selection: locked })}
      />,
    );
    expect(container.querySelector('[data-handle="rotate-selection"]')).toBeNull();
  });

  it('drops unfinished drawings and resize controls when editing becomes unavailable', () => {
    const selection = { selection: [shape], selected: shape, draft: shape };
    const { container, rerender } = render(<DrawingLayer drawing={drawing(selection)} />);
    expect(container.querySelector('.drawing-draft')).not.toBeNull();
    expect(container.querySelector('[data-handle]')).not.toBeNull();
    rerender(<DrawingLayer drawing={drawing({ ...selection, active: false })} />);
    expect(container.querySelector('.drawing-draft')).toBeNull();
    expect(container.querySelector('[data-handle]')).toBeNull();
    expect(container.querySelector('[data-drawing="visible"]')).not.toBeNull();
  });
});

it('moves the anchored shape and its label about one pivot and restores the drawing when playback ends', () => {
  const clock = createDrawingClock();
  const moving: BoardDrawing = {
    ...shape,
    anchorId: 'sender',
    motion: {
      pivot: [-20, 0],
      keyframes: [{ time: 2, x: 20, rotation: 180, scale: 2, opacity: 0 }],
    },
  };
  const page = { ...board, drawings: [moving] };
  const { container } = render(<DrawingLayer clock={clock} drawing={drawing({ board: page })} />);
  expect(container.querySelector('[data-animation]')).toBeNull();
  act(() => clock.set(1));
  const layers = container.querySelectorAll('[data-animation=visible]');
  expect(layers).toHaveLength(2);
  for (const group of layers) {
    expect(group.getAttribute('transform')).toBe(
      'translate(110 215) rotate(90) scale(1.5) translate(-100 -215)',
    );
    expect(group.getAttribute('opacity')).toBe('0.5');
  }
  act(() => clock.set(null));
  expect(container.querySelector('[data-animation]')).toBeNull();
  expect(moving.x).toBe(0);
  const sweep = drawingMotionBounds(page);
  expect(Math.max(...sweep.map((b) => b.y + b.height))).toBeGreaterThanOrEqual(215 + 1.5 * 40);
});
