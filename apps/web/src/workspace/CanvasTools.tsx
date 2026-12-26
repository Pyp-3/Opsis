import { ROW_GAP, nodeHeight } from './geometry';
import { BrandMark } from './BrandMark';
import {
  ArrowUpRight,
  ChevronsRight,
  Expand,
  Palette,
  Plus,
  Redo2,
  Undo2,
  ZoomIn,
  ZoomOut,
  ListTree,
  ArrowDownToLine,
  Wrench,
} from 'lucide-react';
import type { BoardSnapshot } from '@opsis/schema';
import { navigate } from '../router';
import type { useBoardPages } from './useBoardPages';
import type { useCanvasViewport } from './useCanvasViewport';
import type { useRememberedOpen } from './useRememberedOpen';

export function CanvasTools({
  pages,
  busy,
  readOnly,
  history,
  undo,
  viewport,
  arrangeDownward,
  selectNode,
  disclosure,
}: {
  pages: Pick<ReturnType<typeof useBoardPages>, 'board' | 'commit'>;
  busy: boolean;
  readOnly: boolean;
  history: BoardSnapshot;
  undo: (redo?: boolean) => void;
  viewport: ReturnType<typeof useCanvasViewport>;
  arrangeDownward: () => Promise<void>;
  selectNode: (id: string) => void;
  disclosure: ReturnType<typeof useRememberedOpen>;
}) {
  const { board, commit } = pages;
  const { flow, fit, readingView } = viewport;
  const [toolsOpen, setToolsOpen] = disclosure;
  return (
    <div
      className={`canvas-tools ${toolsOpen ? '' : 'is-collapsed'}`}
      role="toolbar"
      aria-label="Canvas tools"
    >
      {toolsOpen ? (
        <>
          <button
            aria-label="Undo"
            title="Undo (Ctrl / ⌘ Z)"
            disabled={busy || !history.past.length}
            onClick={() => undo()}
          >
            <Undo2 size={16} />
          </button>
          <button
            aria-label="Redo"
            title="Redo"
            disabled={busy || !history.future.length}
            onClick={() => undo(true)}
          >
            <Redo2 size={16} />
          </button>
          <div className="diagram-tools">
            <span />
            <button
              aria-label="Zoom out"
              title="Zoom out"
              onClick={() => void flow.zoomOut({ duration: 200 })}
            >
              <ZoomOut size={16} />
            </button>
            <button
              aria-label="Zoom in"
              title="Zoom in"
              onClick={() => void flow.zoomIn({ duration: 200 })}
            >
              <ZoomIn size={16} />
            </button>
            <button aria-label="Fit diagram" title="Fit diagram" onClick={fit}>
              <Expand size={16} />
            </button>
            <button aria-label="Read from top" title="Read from top at 100%" onClick={readingView}>
              <ArrowDownToLine size={16} />
            </button>
            <button
              aria-label="Arrange downward"
              title="Arrange downward (undoable)"
              disabled={busy || !board}
              onClick={() => void arrangeDownward()}
            >
              <ListTree size={16} />
            </button>
            <button
              aria-label="Canvas colours"
              title="Canvas look & details"
              disabled={!board || readOnly}
              onClick={() => navigate('/canvas/settings')}
            >
              <Palette size={16} />
            </button>
            <span />
          </div>
          <button
            aria-label="Add a concept"
            title="Add a concept"
            disabled={busy || !board || board.nodes.length >= 50}
            onClick={() => {
              if (!board) return;
              const id = crypto.randomUUID();
              const x = Math.min(...Object.values(board.positions).map((p) => p.x), 24);
              const y = board.nodes.length
                ? Math.max(
                    ...board.nodes.map(
                      (node) => (board.positions[node.id]?.y ?? 0) + nodeHeight(node),
                    ),
                  ) + ROW_GAP
                : 24;
              commit({
                ...board,
                nodes: [
                  ...board.nodes,
                  {
                    id,
                    label: 'New concept',
                    icon: 'lightbulb',
                    summary: 'Add a short description.',
                    explanation: 'Describe this concept and how it connects to the diagram.',
                    kind: 'step',
                  },
                ],
                positions: { ...board.positions, [id]: { x, y } },
              });
              selectNode(id);
            }}
          >
            <Plus size={17} />
          </button>
          <span />
          <button
            aria-label="Hide canvas tools"
            title="Tuck the tools away"
            aria-expanded
            onClick={() => setToolsOpen(false)}
          >
            <ChevronsRight size={16} />
          </button>
        </>
      ) : (
        <button
          aria-label="Show canvas tools"
          title="Undo, zoom, fit and more"
          aria-expanded={false}
          onClick={() => setToolsOpen(true)}
        >
          <Wrench size={16} />
        </button>
      )}
    </div>
  );
}

export function CanvasWelcome({
  busy,
  onQuestion,
}: {
  busy: boolean;
  onQuestion: (question: string) => void;
}) {
  return (
    <section className="canvas-welcome" aria-label="Welcome to Opsis">
      <div className="welcome-identity">
        <span className="welcome-mark">
          <BrandMark size={64} />
        </span>
        <span className="welcome-wordmark">
          opsis<span>.</span>
        </span>
      </div>
      <h2>See what you mean.</h2>
      <p className="welcome-description">Turn a question into a diagram you can explore.</p>
      <h3>Start with a question</h3>
      <ul aria-label="Suggested questions">
        {[
          'How does a vaccine train the immune system?',
          'What happens when I tap my card to pay?',
          'How does the water cycle work?',
        ].map((question) => (
          <li key={question}>
            <button disabled={busy} onClick={() => onQuestion(question)}>
              <span>{question}</span>
              <ArrowUpRight size={15} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
