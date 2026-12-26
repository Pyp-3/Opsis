import { useEffect, useState } from 'react';
import { LogIn } from 'lucide-react';
import { hasModel, boardPage, resolvePageId } from '@opsis/schema';
import { useSharedBoard } from './useSharedBoard';
import { ReadOnlyBoard } from './ReadOnlyBoard';
import { ReaderViewTabs, SharedModel, type ReaderView } from './ReaderViewTabs';
import { InfoBook } from './InfoBook';
import { BrandMark } from './BrandMark';
import { navigate } from '../router';
import { appPath, appUrl } from '../app-url';
import './styles/shared-board.css';

/**
 * A shared board for someone who is not signed in: the owner chose "Anyone with the link" (or
 * Public). It is read-only: the canvas of each page to explore and play, its concepts, and the
 * pages to turn.
 * Hidden pages never arrive, except the one whose own link was opened.
 */
export function GuestBoard({
  boardId,
  pageId,
  onUnavailable,
}: {
  boardId: string;
  pageId: string | null;
  /** The board is not shared by link: it may still be the reader's own, after signing in. */
  onUnavailable: () => void;
}) {
  const path = `/v1/guest/boards/${encodeURIComponent(boardId)}${pageId ? `?page=${encodeURIComponent(pageId)}` : ''}`;
  const state = useSharedBoard(path);
  const [selection, setSelection] = useState({ path, page: pageId });
  const [readerView, setReaderView] = useState<ReaderView>('canvas');
  const requested = selection.path === path ? selection.page : pageId;
  useEffect(() => {
    if (state.status === 'missing') onUnavailable();
  }, [state.status, onUnavailable]);

  const board = state.status === 'ready' ? state.entry.snapshot.board : null;
  const currentPage = resolvePageId(board, requested);
  const view = board ? boardPage(board, currentPage) : null;
  useEffect(() => {
    document.title = view ? `${view.title} · Opsis` : 'Opsis';
    return () => {
      document.title = 'Opsis';
    };
  }, [view]);

  const signIn = () => navigate(`/login?next=${encodeURIComponent(appPath() + location.search)}`);
  const header = (
    <header className="shared-header">
      <a
        href={appUrl('/login')}
        className="shared-brand"
        aria-label="Opsis"
        onClick={(event) => {
          event.preventDefault();
          signIn();
        }}
      >
        <BrandMark size={26} />
      </a>
      <div className="shared-title">
        <h1>{view?.title ?? 'Shared board'}</h1>
        {state.status === 'ready' && (
          <small>Shared by {state.entry.owner?.name ?? 'someone'} · view only</small>
        )}
      </div>
      {state.status === 'ready' && board && (
        <ReaderViewTabs
          hasModel={hasModel(view?.model3d)}
          view={readerView}
          onView={setReaderView}
        />
      )}
      <button type="button" className="secondary-button" onClick={signIn}>
        <LogIn size={15} aria-hidden /> Sign in
      </button>
    </header>
  );

  if (state.status !== 'ready' || !board || !view)
    return (
      <div className="shared-page">
        {header}
        <main className="shared-message">
          {state.status === 'loading' ? (
            <p role="status">Opening the shared board…</p>
          ) : state.status === 'missing' ? (
            <>
              <h2>This board isn’t shared by link</h2>
              <p>
                Its owner may have made it private. If it was shared with your account, sign in to
                open it.
              </p>
              <button type="button" onClick={signIn}>
                <LogIn size={15} aria-hidden /> Sign in
              </button>
            </>
          ) : state.status === 'error' ? (
            <p role="alert">{state.message}</p>
          ) : (
            <p>This board is empty.</p>
          )}
        </main>
      </div>
    );

  if (readerView === 'model' && hasModel(view.model3d))
    return (
      <div className="shared-page">
        {header}
        <main className="shared-info">
          <SharedModel board={view} key={currentPage} />
        </main>
      </div>
    );
  if (readerView === 'info')
    return (
      <div className="shared-page">
        {header}
        <main className="shared-info">
          <InfoBook
            document={board}
            pageId={currentPage}
            boardId={boardId}
            editable={false}
            signedOut
            showReadingControls={false}
            onOpenPage={(page) => setSelection({ path, page })}
          />
        </main>
      </div>
    );

  return (
    <div className="shared-page">
      {header}
      <main className="shared-main">
        <ReadOnlyBoard
          board={board}
          boardId={boardId}
          pageId={currentPage}
          onPage={(page) => setSelection({ path, page })}
          label="Shared diagram"
          className="shared-canvas"
        />
        <section className="shared-concepts" aria-label="Concepts">
          {state.updated && (
            <p role="status">Board updated. Play again to hear the latest version.</p>
          )}
          {view.description && <p className="shared-description">{view.description}</p>}
          {view.nodes.length ? (
            <ol>
              {view.nodes.map((node) => (
                <li key={node.id}>
                  <details>
                    <summary>
                      <strong>{node.label}</strong>
                      <span>{node.summary}</span>
                    </summary>
                    <p>{node.explanation}</p>
                    {node.notes && (
                      <p>
                        <strong>Notes:</strong> {node.notes}
                      </p>
                    )}
                  </details>
                </li>
              ))}
            </ol>
          ) : (
            <p className="shared-description">No concepts on this page.</p>
          )}
        </section>
      </main>
    </div>
  );
}
