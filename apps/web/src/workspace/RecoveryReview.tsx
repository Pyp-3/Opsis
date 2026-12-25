import { useEffect, useMemo, useState } from 'react';
import { compareBoards } from '@opsis/schema';
import { History } from 'lucide-react';
import { AUTH_EXPIRED, boardLibraryApi, BoardEntrySchema } from './board-library-api';
import { ComparisonResults } from './BoardComparison';
import type { RecoveryEntry } from './board-recovery';

type Review =
  { state: 'checking' | 'offline' | 'missing' } | { state: 'ready'; saved: RecoveryEntry };

export function RecoveryReview({
  local,
  onOpen,
}: {
  local: RecoveryEntry;
  onOpen: (entry: RecoveryEntry) => void;
}) {
  const [review, setReview] = useState<Review>({ state: 'checking' });
  const [discard, setDiscard] = useState(false);
  useEffect(() => {
    if (review.state !== 'checking') return;
    let live = true;
    async function check() {
      try {
        const response = await boardLibraryApi.read(local.id, local.revealedPage);
        if (!live) return;
        if (response.status === 401) {
          window.dispatchEvent(new Event(AUTH_EXPIRED));
          return;
        }
        if (response.status === 404 || response.status === 403) {
          setReview({ state: 'missing' });
          return;
        }
        if (!response.ok) throw new Error();
        const saved = BoardEntrySchema.parse(await response.json());
        if (!live) return;
        if (saved.id !== local.id) throw new Error();
        const entry = { ...saved, error: '' };
        // A save can reach the server just before the tab closes, without a receipt.
        if (JSON.stringify(saved.snapshot) === JSON.stringify(local.snapshot)) onOpen(entry);
        else setReview({ state: 'ready', saved: entry });
      } catch {
        if (live) setReview({ state: 'offline' });
      }
    }
    void check();
    return () => {
      live = false;
    };
  }, [local, onOpen, review.state]);

  const saved = review.state === 'ready' ? review.saved : null;
  const baseline = saved?.snapshot ?? local.savedSnapshot;
  const differences = useMemo(
    () => compareBoards(baseline?.board ?? null, local.snapshot.board),
    [baseline, local],
  );
  const canResume = saved
    ? saved.access !== 'viewer' && saved.revision === local.revision
    : review.state === 'missing' && !local.revision;
  const copy = () => {
    const { board } = local.snapshot;
    onOpen({
      id: crypto.randomUUID(),
      revision: 0,
      error: '',
      snapshot: {
        ...local.snapshot,
        board: board ? { ...board, title: `${board.title.slice(0, 88)} (recovered)` } : null,
      },
    });
  };

  return (
    <main className="recovery-review">
      <section aria-labelledby="recovery-heading">
        <span className="eyebrow">
          <History size={16} /> Board recovery
        </span>
        <h1 id="recovery-heading">Review unsaved changes</h1>
        <h2>{local.snapshot.board?.title ?? saved?.snapshot.board?.title ?? 'Untitled canvas'}</h2>
        {review.state === 'checking' ? (
          <p role="status">Checking the saved version…</p>
        ) : (
          <>
            {saved ? (
              <p>
                Saved revision {saved.revision} · Your edits started from revision {local.revision}.{' '}
                {canResume
                  ? 'Resuming will save your edits to this board.'
                  : 'Keep your edits in a separate copy to leave the saved board unchanged.'}
              </p>
            ) : (
              <p role="status">
                {review.state === 'offline'
                  ? 'Could not reach the saved board.'
                  : local.revision
                    ? 'The saved board is no longer available.'
                    : 'This board has no saved version yet.'}{' '}
                {baseline
                  ? 'Comparing with the last snapshot on this device.'
                  : 'Showing your local content.'}
              </p>
            )}
            {baseline && (
              <p>
                Undo / redo steps · {saved ? 'Saved' : 'Last snapshot'} {baseline.past.length} /{' '}
                {baseline.future.length} · Local {local.snapshot.past.length} /{' '}
                {local.snapshot.future.length}
              </p>
            )}
            <ComparisonResults
              differences={differences}
              before={saved ? 'Saved' : baseline ? 'Last snapshot' : 'Empty board'}
              after="Local edits"
            />
            {differences.length === 0 && (
              <p>The visible content matches. The undo or redo history may differ.</p>
            )}
            {discard && (
              <p role="alert">
                Discard these local edits and their history? This cannot be undone.
              </p>
            )}
            <div className="recovery-actions">
              {discard && saved ? (
                <>
                  <button onClick={() => setDiscard(false)}>Cancel</button>
                  <button className="discard" onClick={() => onOpen(saved)}>
                    Discard local edits
                  </button>
                </>
              ) : (
                <>
                  {canResume && <button onClick={() => onOpen(local)}>Resume editing</button>}
                  {(saved || !!local.revision || review.state === 'offline') && (
                    <button onClick={copy}>Recover as separate copy</button>
                  )}
                  {saved ? (
                    <button onClick={() => setDiscard(true)}>Use saved version</button>
                  ) : (
                    <button onClick={() => setReview({ state: 'checking' })}>Check again</button>
                  )}
                </>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
