// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyBoard, type BoardDocument, type BoardDrawing } from '@opsis/schema';
import { DrawingControls, useCanvasDrawing } from './CanvasDrawing';
import { DrawingLayer } from './CanvasDrawingLayer';
import { useBoardHistory } from './useBoardHistory';

vi.mock('@xyflow/react', () => ({
  useReactFlow: () => ({
    getZoom: () => 2,
    screenToFlowPosition: ({ x, y }: { x: number; y: number }) => ({ x: x / 2, y: y / 2 }),
  }),
  useViewport: () => ({ x: 0, y: 0, zoom: 2 }),
  ViewportPortal: ({ children }: { children: React.ReactNode }) => children,
}));

beforeEach(() => {
  vi.stubGlobal('PointerEvent', MouseEvent);
  Element.prototype.setPointerCapture = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture');
  localStorage.clear();
});

const shape: BoardDrawing = {
  id: 'attached',
  shape: 'rect',
  x: 0,
  y: 0,
  width: 40,
  height: 20,
  ink: 'ink',
  line: 'solid',
  strokeWidth: 2,
  anchorId: 'concept',
};
const initial: BoardDocument = {
  ...createEmptyBoard(),
  positions: { concept: { x: 100, y: 200 } },
  drawingLayers: [
    { id: 'hidden', name: 'Hidden', hidden: true },
    { id: 'locked', name: 'Locked', locked: true },
  ],
  drawings: [
    shape,
    { ...shape, id: 'free', anchorId: undefined, x: 200, y: 200 },
    { ...shape, id: 'locked', x: 1000, locked: true },
    { ...shape, id: 'hidden', x: 2000, layerId: 'hidden' },
    { ...shape, id: 'locked-layer', x: 3000, layerId: 'locked' },
  ],
};

function setup(board = initial) {
  let history!: ReturnType<typeof useBoardHistory>;
  function Canvas() {
    history = useBoardHistory({ board, past: [], future: [] });
    const drawing = useCanvasDrawing({ ...history, editable: true, onSelect: () => {} });
    return (
      <>
        <DrawingLayer drawing={drawing} />
        <DrawingControls drawing={drawing} />
        <button onClick={() => history.travel()}>Undo test edit</button>
        <button onClick={() => history.travel(true)}>Redo test edit</button>
      </>
    );
  }
  const view = render(<Canvas />);
  fireEvent.click(screen.getByRole('button', { name: 'Show drawing tools' }));
  fireEvent.click(screen.getByRole('button', { name: 'Select drawings' }));
  fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
  const surface = screen.getByTestId('drawing-surface');
  const handle = view.container.querySelector('[data-handle="rotate-selection"]')!;
  const start = {
    clientX: Number(handle.getAttribute('cx')) * 2,
    clientY: Number(handle.getAttribute('cy')) * 2,
    button: 0,
  };
  return { ...view, surface, start, history: () => history };
}

describe('drawing animation', () => {
  function inspect(motion?: BoardDrawing['motion'], locked = false) {
    const id = locked ? 'locked' : shape.id;
    const board = motion
      ? {
          ...initial,
          drawings: initial.drawings!.map((item) => (item.id === id ? { ...item, motion } : item)),
        }
      : initial;
    const view = setup(board);
    expect(screen.queryByText('Animation')).toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    const edge = { clientX: locked ? 2240 : 240, clientY: 400, button: 0 };
    fireEvent.pointerDown(view.surface, edge);
    fireEvent.pointerUp(view.surface, edge);
    fireEvent.click(screen.getByText('Animation'));
    return view.history;
  }

  const edit = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

  it('adds an anchored drawing animation as one edit and restores it through undo and redo', () => {
    const history = inspect();
    edit('Time (s)', '2.5');
    edit('Turn (°)', '360');
    edit('Easing', 'smooth');
    fireEvent.click(screen.getByText('Pivot offset'));
    edit('Pivot X', '-20');
    expect(history().board).toEqual(initial);
    click('Add keyframe');
    const motion = { keyframes: [{ time: 2.5, rotation: 360, easing: 'smooth' }], pivot: [-20, 0] };
    expect(history().board!.drawings![0]).toEqual({ ...shape, motion });
    expect(history().snapshot.past).toEqual([initial]);
    click('Undo test edit');
    expect(history().board).toEqual(initial);
    click('Redo test edit');
    expect((screen.getByLabelText('Turn (°)') as HTMLInputElement).value).toBe('360');
    click('Remove animation');
    expect(history().board).toEqual(initial);
  });

  it('edits sparse agent keyframes and rejects duplicate times without changing the board', () => {
    const start = { time: 0, x: 20, opacity: 0 };
    const end = { time: 3, y: -10, easing: 'hold' as const };
    const history = inspect({ keyframes: [start, end], pivot: [4, 5] });
    edit('Animation keyframe', '3');
    edit('Scale', '1.5');
    click('Update keyframe');
    edit('Animation keyframe', 'new');
    edit('Time (s)', '3');
    edit('Animation opacity', '1');
    click('Add keyframe');
    expect(screen.getByRole('alert').textContent).toMatch(/time/i);
    expect(history().snapshot.past).toHaveLength(1);
    edit('Time (s)', '1');
    click('Add keyframe');
    const motion = () => history().board!.drawings![0]!.motion;
    expect(motion()).toEqual({
      keyframes: [start, { time: 1, opacity: 1 }, { ...end, scale: 1.5 }],
      pivot: [4, 5],
    });
    click('Delete keyframe');
    expect(motion()!.keyframes).toEqual([start, { ...end, scale: 1.5 }]);
    edit('Animation keyframe', '3');
    click('Delete keyframe');
    expect(screen.getByRole('alert').textContent).toMatch(/after time zero/i);
    expect(motion()!.keyframes).toHaveLength(2);
  });

  it('lets a reader inspect every keyframe on a locked drawing without editing it', () => {
    const history = inspect(
      {
        keyframes: [
          { time: 1, x: 5 },
          { time: 2, x: 10 },
        ],
      },
      true,
    );
    edit('Animation keyframe', '2');
    const x = screen.getByLabelText('Offset X') as HTMLInputElement;
    expect(x.value).toBe('10');
    expect(x.matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Remove animation' })).toBeNull();
    expect(history().snapshot.past).toHaveLength(0);
  });

  it('tracks inherited values when retiming and restores the saved draft on undo', () => {
    const first = { time: 1, x: 12 };
    const second = { time: 2, y: -5 };
    const history = inspect({ keyframes: [first, second] });
    edit('Animation keyframe', '2');
    const x = screen.getByLabelText('Offset X') as HTMLInputElement;
    expect(x.placeholder).toBe('12');
    edit('Time (s)', '0.5');
    expect(x.placeholder).toBe('0');
    click('Update keyframe');
    expect(history().board!.drawings![0]!.motion!.keyframes).toEqual([{ time: 0.5, y: -5 }, first]);
    edit('Offset Y', '0');
    click('Update keyframe');
    click('Undo test edit');
    expect((screen.getByLabelText('Offset Y') as HTMLInputElement).value).toBe('-5');
  });

  it('allows editing but prevents adding beyond 32 keyframes', () => {
    const keyframes = Array.from({ length: 32 }, (_, x) => ({ time: x + 1, x }));
    const history = inspect({ keyframes });
    const menu = () => screen.getByLabelText('Animation keyframe') as HTMLSelectElement;
    expect(menu().options).toHaveLength(32);
    expect(menu().querySelector('[value="new"]')).toBeNull();
    click('Delete keyframe');
    expect(history().board!.drawings![0]!.motion!.keyframes).toEqual(keyframes.slice(1));
    expect(menu().querySelector('[value="new"]')).not.toBeNull();
  });
});

describe('selection rotation gestures', () => {
  it('rotates original drawings as one undoable edit, preserving attachments and locks', () => {
    const view = setup();
    expect(view.start).toEqual({ clientX: 340, clientY: 376, button: 0 });
    fireEvent.pointerDown(view.surface, view.start);
    // Two move events must use the original geometry, rather than compounding rotations.
    fireEvent.pointerMove(view.surface, { clientX: 380, clientY: 390 });
    fireEvent.pointerMove(view.surface, { clientX: 384, clientY: 420 });
    expect(view.history().snapshot.past).toHaveLength(0);
    fireEvent.pointerUp(view.surface, { clientX: 384, clientY: 420 });
    const result = view.history().board!;
    expect(result.drawings![0]).toMatchObject({ anchorId: 'concept', x: 50, y: -50, rotation: 90 });
    expect(result.drawings![1]).toMatchObject({ x: 150, y: 250, rotation: 90 });
    expect(result.drawings!.slice(2)).toEqual(initial.drawings!.slice(2));
    expect(view.history().snapshot.past).toEqual([initial]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo test edit' }));
    expect(view.history().board).toEqual(initial);
    fireEvent.click(screen.getByRole('button', { name: 'Redo test edit' }));
    expect(view.history().board).toEqual(result);
  });

  it('snaps the group delta to 15 degrees with Shift and ends a cancelled pointer gesture', () => {
    const view = setup();
    fireEvent.pointerDown(view.surface, view.start);
    const radians = ((-90 + 23) * Math.PI) / 180;
    fireEvent.pointerMove(view.surface, {
      clientX: (170 + 22 * Math.cos(radians)) * 2,
      clientY: (210 + 22 * Math.sin(radians)) * 2,
      shiftKey: true,
    });
    expect(view.history().board!.drawings![0]!.rotation).toBe(30);
    expect(view.history().board!.drawings![1]!.rotation).toBe(30);
    fireEvent.pointerCancel(view.surface);
    expect(view.history().snapshot.past).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Undo test edit' }));
    expect(view.history().board).toEqual(initial);
  });
});
