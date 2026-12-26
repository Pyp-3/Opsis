import {
  useRef,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  Background,
  ConnectionMode,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
} from '@xyflow/react';
import { Play } from 'lucide-react';
import { boardPage, type BoardDocument } from '@opsis/schema';
import { BoardPages } from './BoardPages';
import { IconNode } from './IconNode';
import { RoutedConnection } from './RoutedConnection';
import { useBoardDiagram, type PlaybackFocus } from './useBoardDiagram';
import { useProcessEngine } from './useProcessEngine';
import { useCanvasDrawing } from './CanvasDrawing';
import { DrawingLayer } from './CanvasDrawingLayer';
import { applyLook, lookOf } from './canvas-theme';

import type { Beat } from '@opsis/schema';
import { followCanvasStep } from './playback';
import { createDrawingClock, type DrawingClock } from './drawing-playback';
import { canPlay, playbackTimeline } from '@opsis/schema';
import { PageModel } from './CanvasModel';
import { setNarrationSource } from './narrator';
import '@xyflow/react/dist/style.css';
import './workspace.css';

const ProcessPlayer = lazy(() =>
  import('./ProcessPlayer').then((module) => ({ default: module.ProcessPlayer })),
);
const nodeTypes = { concept: IconNode };
const edgeTypes = { routed: RoutedConnection };
const noEdit = () => undefined;

/** A board's diagram and drawings to explore (pan, zoom) without changing anything. */
export function PublicCanvas({
  board,
  playback = null,
  drawingClock,
  label = 'Read-only diagram',
  className = '',
  process: shared,
  children,
}: {
  board: BoardDocument;
  /** Calculated sample data, when the caller already runs the process engine for this board. */
  process?: ReturnType<typeof useProcessEngine>;
  /** What the process player has reached, so the diagram reveals step by step. */
  playback?: PlaybackFocus | null;
  drawingClock?: DrawingClock;
  label?: string;
  className?: string;
  /** Overlays, such as the page bar and the player. */
  children?: ReactNode;
}) {
  const own = useProcessEngine(shared ? null : board);
  const { nodes, edges } = useBoardDiagram(board, null, null, playback, shared ?? own);
  const boardRef = useMemo(() => ({ current: board }), [board]);
  const drawing = useCanvasDrawing({
    board,
    boardRef,
    editable: false,
    setBoard: noEdit,
    commit: noEdit,
    begin: noEdit,
    end: noEdit,
    onSelect: noEdit,
  });
  const look = lookOf(board);
  useEffect(() => {
    applyLook({ canvas: look.canvas, icon: look.icon });
  }, [look.canvas, look.icon]);
  return (
    <section className={`blueprint ${className}`} aria-label={label}>
      <ReactFlow
        nodes={nodes.map((node) => ({ ...node, draggable: false }))}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        // As on the editable canvas: every port is a source, so arrows may end at any of them.
        connectionMode={ConnectionMode.Loose}
        nodesDraggable={false}
        nodesConnectable={false}
        edgesReconnectable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        fitView
        minZoom={0.1}
        maxZoom={2}
      >
        <Background />
        {/* Top right, clear of the page bar and the player along the bottom. */}
        <Controls showInteractive={false} position="top-right" />
        <DrawingLayer clock={drawingClock} playback={playback} drawing={drawing} />
      </ReactFlow>
      {children}
    </section>
  );
}

/**
 * A shared board for people who only view it: the interactive canvas of one page, its pages to
 * turn, and the process player with narration. Nothing here can change the board.
 */
export function ReadOnlyBoard(props: {
  /** The board as viewers receive it: hidden pages are already left out. */
  board: BoardDocument;
  boardId: string;
  pageId: string | null;
  onPage: (pageId: string) => void;
  label?: string;
  className?: string;
}) {
  // A changed saved document invalidates the old script. Unmounting the player stops its
  // audio and pending playback callbacks; identical refreshes keep the current view intact.
  const content = useMemo(() => JSON.stringify(props.board), [props.board]);
  return (
    <ReactFlowProvider key={`${props.boardId}:${props.pageId ?? ''}`}>
      <ReadOnlyPage key={content} {...props} />
    </ReactFlowProvider>
  );
}

function ReadOnlyPage({
  board: whole,
  boardId,
  pageId,
  onPage,
  label,
  className,
}: Parameters<typeof ReadOnlyBoard>[0]) {
  const board = useMemo(() => boardPage(whole, pageId), [whole, pageId]);
  const flow = useReactFlow();
  const stage = useRef<HTMLDivElement>(null);
  const [drawingClock] = useState(createDrawingClock);
  const [playerOpen, setPlayerOpen] = useState(false);
  const [playback, setPlayback] = useState<PlaybackFocus | null>(null);
  const process = useProcessEngine(board);
  useEffect(() => {
    if (board.nodes.length || !board.drawings?.length) return;
    const frame = requestAnimationFrame(() =>
      followCanvasStep(flow, board, playbackTimeline(board), 0),
    );
    return () => cancelAnimationFrame(frame);
  }, [flow, board]);
  const followBeat = useCallback(
    (beats: Beat[], index: number) => setPlayback(followCanvasStep(flow, board, beats, index)),
    [flow, board],
  );
  const close = useCallback(() => {
    setPlayerOpen(false);
    setPlayback(null);
  }, []);
  // The narrator only reads people without a member account this board's own script.
  useEffect(() => {
    setNarrationSource({ id: boardId, ...(pageId ? { page: pageId } : {}) });
    return () => setNarrationSource(null);
  }, [boardId, pageId]);
  return (
    <PublicCanvas
      drawingClock={drawingClock}
      board={board}
      playback={playback}
      process={process}
      {...(label ? { label } : {})}
      className={`read-only-board ${className ?? ''}`}
    >
      <div ref={stage} className="playback-stage" />
      {!playerOpen && <PageModel board={board} />}
      {!playerOpen && canPlay(board) && (
        <button
          type="button"
          className="play-process read-only-play"
          onClick={() => setPlayerOpen(true)}
        >
          <Play size={13} fill="currentColor" /> Play the process
        </button>
      )}
      {whole.pages && !playerOpen && (
        <BoardPages
          document={whole}
          pageId={pageId}
          boardId={boardId}
          editable={false}
          onOpen={onPage}
          onChange={noEdit}
        />
      )}
      {playerOpen && (
        <div className="composer-wrap">
          <Suspense fallback={<p role="status">Loading player…</p>}>
            <ProcessPlayer
              stage={stage}
              onDrawingTime={drawingClock.set}
              board={board}
              disabled={false}
              process={process}
              onBeat={followBeat}
              onClose={close}
            />
          </Suspense>
        </div>
      )}
    </PublicCanvas>
  );
}
