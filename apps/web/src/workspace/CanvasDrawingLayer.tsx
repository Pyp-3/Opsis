import type { PlaybackFocus } from './useBoardDiagram';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { motionPivot, type DrawingClock } from './drawing-playback';
import { useViewport, ViewportPortal } from '@xyflow/react';
import {
  absoluteDrawing,
  drawingBounds,
  drawingPose,
  drawingFrame,
  footnoteMarkLabel,
  footnoteMarks,
  isDrawingEditable,
  rotationCentre,
  visibleDrawings,
  type AgentDrawing,
  type BoardDocument,
  type BoardDrawing,
} from '@opsis/schema';
import { DrawingShape } from './DrawingShape';
import {
  boxBetween,
  drawingBox,
  resizeHandles,
  ROTATION_HANDLE_OFFSET,
  selectionRotationHandle,
  type Point,
} from './canvas-drawing';
import { lookOf, paletteOf } from './canvas-theme';

/**
 * The drawings, rendered as children of React Flow so they follow its pan and zoom. Lines and
 * shapes are painted between the grid and the diagram, so icons and arrows stay on top; words,
 * the selection outlines, resize handles and the shape being drawn are painted above it.
 * Hidden layers are not drawn.
 */
export function DrawingLayer({
  drawing,
  provisional,
  playback,
  clock,
}: {
  drawing: {
    board: BoardDocument | null;
    selection: readonly BoardDrawing[];
    selected: BoardDrawing | null;
    marquee: { from: Point; to: Point } | null;
    active: boolean;
    draft: BoardDrawing | null;
    rotationHandle?: Point | null;
  };
  /**
   * An agent's sketch drawings as they stream in, painted faintly above the board until the
   * answer is validated and reviewed. Ones attached to a concept not yet on the canvas wait.
   */
  playback?: PlaybackFocus | null;
  clock?: DrawingClock | undefined;
  provisional?: readonly AgentDrawing[] | undefined;
}) {
  const { x, y, zoom } = useViewport();
  const { board, selection, selected, marquee } = drawing;
  // A shape half-drawn when the board became read-only is dropped.
  const draft = drawing.active ? drawing.draft : null;
  const halo = paletteOf(lookOf(board)).deep;
  const scale = board?.drawingScale;
  const drawings = useMemo(
    () =>
      (board ? visibleDrawings(board) : []).map((item) => absoluteDrawing(item, board!.positions)),
    [board],
  );
  const streaming = useMemo(
    () =>
      (provisional ?? []).flatMap((item) =>
        item.anchorId && !board?.positions[item.anchorId]
          ? []
          : [absoluteDrawing(item as BoardDrawing, board?.positions ?? {})],
      ),
    [provisional, board],
  );
  if (!drawings.length && !streaming.length && !draft && !marquee) return null;
  const outlines = board ? selection.map((item) => absoluteDrawing(item, board.positions)) : [];
  const resizable =
    board && selected && drawing.active && isDrawingEditable(selected, board.drawingLayers)
      ? absoluteDrawing(selected, board.positions)
      : null;
  const rotation =
    board && drawing.active
      ? selectionRotationHandle(
          board,
          selection.map((item) => item.id),
          zoom,
        )
      : null;
  const rotationHandle = rotation ? (drawing.rotationHandle ?? rotation.at) : null;
  const emphasis = (id: string) =>
    !playback
      ? undefined
      : playback.current.has(id)
        ? 'current'
        : playback.drawings.has(id)
          ? 'past'
          : 'future';
  const renderMark = (item: BoardDrawing, part: 'shape' | 'label') => {
    const mark = <DrawingShape drawing={item} halo={halo} part={part} scale={scale} />;
    return item.motion && clock ? (
      <MovingMark clock={clock} item={item}>
        {mark}
      </MovingMark>
    ) : (
      mark
    );
  };
  const area = marquee ? boxBetween(marquee.from, marquee.to) : null;
  return (
    <>
      <svg className="drawing-layer" aria-hidden="true">
        <g transform={`translate(${x} ${y}) scale(${zoom})`}>
          {drawings.map((item) => (
            <g
              key={item.id}
              data-drawing={item.id}
              data-shape={item.shape}
              data-playback={emphasis(item.id)}
            >
              {renderMark(item, 'shape')}
            </g>
          ))}
          {streaming.length > 0 && (
            <g className="drawing-provisional" opacity={0.55}>
              {streaming.map((item) => (
                <g key={item.id} data-provisional-drawing={item.id}>
                  <DrawingShape drawing={item} halo={halo} scale={scale} />
                </g>
              ))}
            </g>
          )}
        </g>
      </svg>
      <ViewportPortal>
        <svg className="drawing-labels" aria-hidden="true">
          {drawings.map((item) => (
            <g
              key={item.id}
              data-drawing-label={item.id}
              data-shape={item.shape}
              data-playback={emphasis(item.id)}
            >
              {renderMark(item, 'label')}
            </g>
          ))}
          {outlines.map((item) => (
            <SelectionOutline key={item.id} drawing={item} zoom={zoom} />
          ))}
          {rotationHandle && (
            <circle
              className="drawing-handle"
              data-handle="rotate-selection"
              cx={rotationHandle[0]}
              cy={rotationHandle[1]}
              r={5 / zoom}
              fill={halo}
              stroke="#ffffff"
              strokeWidth={1.5 / zoom}
            />
          )}
          {resizable &&
            resizeHandles(resizable, ROTATION_HANDLE_OFFSET / zoom).map(({ handle, at }) =>
              handle === 'rotate' ? (
                <g key={handle} className="drawing-handle" data-handle={handle}>
                  <circle
                    cx={at[0]}
                    cy={at[1]}
                    r={5 / zoom}
                    fill={halo}
                    stroke="#ffffff"
                    strokeWidth={1.5 / zoom}
                  />
                </g>
              ) : (
                <rect
                  key={handle}
                  className="drawing-handle"
                  data-handle={handle}
                  x={at[0] - 4 / zoom}
                  y={at[1] - 4 / zoom}
                  width={8 / zoom}
                  height={8 / zoom}
                  fill="#ffffff"
                  stroke={halo}
                  strokeWidth={1.5 / zoom}
                />
              ),
            )}
          {area && (
            <rect
              className="drawing-marquee"
              x={area.x}
              y={area.y}
              width={area.width}
              height={area.height}
              fill="#ffffff"
              fillOpacity={0.06}
              stroke="#ffffff"
              strokeWidth={1 / zoom}
              strokeDasharray={`${3 / zoom} ${3 / zoom}`}
            />
          )}
          {draft && (
            <g className="drawing-draft">
              <DrawingShape drawing={draft} halo={halo} scale={scale} />
            </g>
          )}
          {board && <DrawingFootnoteMarks board={board} zoom={zoom} />}
        </svg>
      </ViewportPortal>
    </>
  );
}

/**
 * The footnote numbers written on drawings and drawing groups, at the top-right of each one's
 * painted bounds, kept the same size on screen at every zoom. They are read in the Info tab.
 */
function DrawingFootnoteMarks({ board, zoom }: { board: BoardDocument; zoom: number }) {
  const marks = useMemo(() => {
    const numbered = footnoteMarks(board);
    if (!numbered.size) return [];
    const visible = visibleDrawings(board);
    const placed: { key: string; numbers: number[]; x: number; y: number }[] = [];
    for (const [key, numbers] of numbered) {
      const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
      const members = visible.filter((item) =>
        kind === 'drawing' ? item.id === id : kind === 'drawing-group' && item.groupId === id,
      );
      if (!members.length) continue;
      const bounds = members.map((item) => drawingBounds(item, board.positions));
      placed.push({
        key,
        numbers,
        x: Math.max(...bounds.map((box) => box.maxX)),
        y: Math.min(...bounds.map((box) => box.minY)),
      });
    }
    return placed;
  }, [board]);
  return (
    <>
      {marks.map(({ key, numbers, x, y }) => {
        const text = numbers.join(',');
        const width = 10 + text.length * 7;
        return (
          <g
            key={key}
            className="footnote-mark"
            data-footnotes={key}
            transform={`translate(${x} ${y}) scale(${1 / zoom})`}
          >
            <title>{footnoteMarkLabel(numbers)}</title>
            <rect x={-width / 2} y={-10} width={width} height={20} rx={10} />
            <text y={4} textAnchor="middle">
              {text}
            </text>
          </g>
        );
      })}
    </>
  );
}

function SelectionOutline({ drawing, zoom }: { drawing: BoardDrawing; zoom: number }) {
  // A rotated box, ellipse or text is outlined in its own frame, turned with it.
  const box = drawing.points ? drawingBox(drawing) : drawingFrame(drawing);
  const centre = rotationCentre(drawing);
  const pad = 6 + drawing.strokeWidth;
  return (
    <rect
      className="drawing-selection"
      data-locked={drawing.locked ? 'true' : undefined}
      transform={
        drawing.rotation ? `rotate(${drawing.rotation} ${centre[0]} ${centre[1]})` : undefined
      }
      x={box.x - pad}
      y={box.y - pad}
      width={box.width + pad * 2}
      height={box.height + pad * 2}
      fill="none"
      stroke="#ffffff"
      strokeWidth={1 / zoom}
      strokeDasharray={drawing.locked ? undefined : `${4 / zoom} ${4 / zoom}`}
    />
  );
}

function MovingMark({
  item,
  clock,
  children,
}: {
  item: BoardDrawing;
  clock: DrawingClock;
  children: ReactNode;
}) {
  const seconds = useSyncExternalStore(clock.subscribe, clock.read);
  const pivot = useMemo(() => motionPivot(item), [item]);
  if (seconds === null || !item.motion) return children;
  const { x, y, rotation, scale, opacity } = drawingPose(item.motion, seconds);
  return (
    <g
      data-animation={item.id}
      transform={`translate(${x + pivot.x} ${y + pivot.y}) rotate(${rotation}) scale(${scale}) translate(${-pivot.x} ${-pivot.y})`}
      opacity={opacity}
    >
      {children}
    </g>
  );
}
