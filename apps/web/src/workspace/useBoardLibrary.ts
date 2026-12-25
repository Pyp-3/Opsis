import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { type BoardSnapshot, type BoardVisibility } from '@opsis/schema';
import { mergeBoardSnapshots } from './board-sync';
import {
  boardLibraryApi,
  BoardEntrySchema as Entry,
  BoardListSchema as List,
  AUTH_EXPIRED,
  type BoardAccess,
} from './board-library-api';
import { restoreLibrary, writeRecovery } from './board-recovery';
export { restoreLibrary, setRecoveryScope } from './board-recovery';
export { AUTH_EXPIRED } from './board-library-api';
export type { BoardAccess } from './board-library-api';

export function useBoardLibrary(
  initial: ReturnType<typeof restoreLibrary>,
  snapshot: BoardSnapshot,
  replace: (next: BoardSnapshot) => void,
  paused = false,
) {
  const active = useRef({ id: initial.id, revision: initial.revision });
  const current = useRef(snapshot);
  const lastSaved = useRef<BoardSnapshot | null>(
    initial.savedSnapshot ?? (initial.revision ? initial.snapshot : null),
  );
  const pausedRef = useRef(paused);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [entries, setEntries] = useState<z.infer<typeof List>>([]);
  const [receipt, setReceipt] = useState<{ text: string; saved: BoardSnapshot | null }>({
    text: '',
    saved: null,
  });
  const setStatus = useCallback(
    (text: string) => setReceipt({ text, saved: lastSaved.current }),
    [],
  );
  // During the debounce the last receipt still describes the prior snapshot.
  const status =
    /^(Saved|Synced)/.test(receipt.text) && receipt.saved !== snapshot ? 'Saving…' : receipt.text;
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState(initial.error);
  const [activeId, setActiveId] = useState(initial.id);
  const [access, setAccessState] = useState<BoardAccess>(initial.access ?? 'owner');
  const [owner, setOwner] = useState(initial.owner?.name ?? '');
  const accessRef = useRef(access);
  /** The hidden page whose link opened this board, so later reads keep showing it. */
  const revealedPage = useRef<string | null>(initial.revealedPage ?? null);
  /** The tab's recovery copy, which also keeps the revealed hidden page across reloads. */
  const remember = useCallback((value: Record<string, unknown>) => {
    writeRecovery({
      ...value,
      ...(revealedPage.current ? { revealedPage: revealedPage.current } : {}),
    });
  }, []);
  const setAccess = useCallback((next: BoardAccess, ownerName = '') => {
    accessRef.current = next;
    setAccessState(next);
    setOwner(ownerName);
  }, []);
  useEffect(() => {
    current.current = snapshot;
    pausedRef.current = paused;
  }, [snapshot, paused]);

  // Polling, mount and manual refreshes can overlap. Publish listings in request order.
  const listRequest = useRef(0);
  const publishedList = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++listRequest.current;
    const response = await boardLibraryApi.list();
    if (response.status === 401) {
      window.dispatchEvent(new Event(AUTH_EXPIRED));
      throw new Error('Your session ended. Sign in again.');
    }
    if (!response.ok) throw new Error('Saved-board service unavailable.');
    const next = List.parse(await response.json());
    if (request > publishedList.current) {
      publishedList.current = request;
      setEntries((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
    }
    return next;
  }, []);
  useEffect(() => {
    // Async network completion synchronizes the library with its external store.
    void refresh().catch((e: Error) => setError(e.message));
  }, [refresh]);

  const save = useCallback(
    (persistEmpty = false) => {
      const job = queue.current
        .catch(() => undefined)
        .then(async () => {
          let target = current.current;
          const identity = active.current;
          // Someone else's board is only viewed here; there is nothing of ours to save.
          if (accessRef.current === 'viewer') return;
          if (lastSaved.current === target && (!persistEmpty || identity.revision)) return;
          if (
            (!persistEmpty || identity.revision) &&
            lastSaved.current &&
            JSON.stringify(lastSaved.current) === JSON.stringify(target)
          ) {
            lastSaved.current = target;
            setStatus(identity.revision ? 'Saved' : '');
            return;
          }
          if (!persistEmpty && !target.board && !target.past.length && !target.future.length) {
            await refresh();
            setStatus('');
            // A no-op autosave must not dismiss a failed board-open message.
            return;
          }
          setStatus('Saving…');
          let recoveredCopy = false;
          const preserveCopy = () => {
            identity.id = crypto.randomUUID();
            identity.revision = 0;
            setActiveId(identity.id);
            lastSaved.current = null;
            target = current.current;
            recoveredCopy = true;
            setAccess('owner');
          };
          let response: Response | undefined;
          for (let attempt = 0; attempt < 4; attempt++) {
            response = await boardLibraryApi.save(identity.id, target, identity.revision);
            if (
              (response.status === 403 || response.status === 404) &&
              accessRef.current === 'editor'
            ) {
              preserveCopy();
              continue;
            }
            if (response.status !== 409) break;
            const latest = await boardLibraryApi.read(identity.id);
            if (latest.status === 404) {
              preserveCopy();
              continue;
            }
            if (!latest.ok)
              throw new Error('Could not sync this board. Local recovery is retained.');
            const remote = Entry.parse(await latest.json());
            try {
              target = mergeBoardSnapshots(lastSaved.current, current.current, remote.snapshot);
            } catch {
              // Preserve all edits if a combined graph exceeds the schema limits.
              preserveCopy();
              continue;
            }
            identity.revision = remote.revision;
            lastSaved.current = remote.snapshot;
            current.current = target;
            replace(target);
          }
          if (response?.status === 409) {
            preserveCopy();
            response = await boardLibraryApi.save(identity.id, target, 0);
          }
          if (!response) throw new Error('Could not save this board.');
          if (!response.ok) {
            const payload = await response.json();
            throw new Error(
              payload.message ?? 'Could not save. Your local recovery copy is retained.',
            );
          }
          const saved = (await response.json()) as { revision: number };
          identity.revision = saved.revision;
          lastSaved.current = target;
          // Never replace a newer local edit with this completed request's older snapshot.
          try {
            remember({
              access: accessRef.current,
              ...active.current,
              snapshot: current.current,
              savedSnapshot: target,
            });
            setError('');
          } catch {
            setError('Saved, but browser recovery storage is unavailable.');
          }
          setStatus(
            recoveredCopy
              ? 'Saved separate copy · concurrent edits retained'
              : target === current.current
                ? 'Saved'
                : 'Saving…',
          );
          await refresh();
        });
      queue.current = job;
      return job.catch((e: Error) => {
        setError(e.message);
        setStatus('Could not save · retry or export');
        throw e;
      });
    },
    [refresh, replace, setAccess, remember, setStatus],
  );

  useEffect(() => {
    let disposed = false;
    let polling = false;
    const sync = () => {
      if (polling || pausedRef.current) return;
      polling = true;
      const job = queue.current
        .catch(() => undefined)
        .then(async () => {
          if (disposed || pausedRef.current) return;
          const list = await refresh();
          const identity = active.current;
          const local = current.current;
          if (
            !identity.revision ||
            (lastSaved.current && JSON.stringify(local) !== JSON.stringify(lastSaved.current))
          )
            return;
          if (list.find((entry) => entry.id === identity.id)?.revision === identity.revision)
            return;
          const response = await boardLibraryApi.read(identity.id, revealedPage.current);
          if (
            disposed ||
            identity !== active.current ||
            local !== current.current ||
            pausedRef.current
          )
            return;
          if (response.status === 404) {
            const empty: BoardSnapshot = { board: null, past: [], future: [] };
            active.current = { id: crypto.randomUUID(), revision: 0 };
            current.current = empty;
            lastSaved.current = empty;
            const wasShared = accessRef.current !== 'owner';
            setActiveId(active.current.id);
            setAccess('owner');
            replace(empty);
            remember({
              access: accessRef.current,
              ...active.current,
              snapshot: empty,
              savedSnapshot: empty,
            });
            setStatus(
              wasShared
                ? 'That board is no longer shared · new canvas ready'
                : 'Board deleted in another view · new canvas ready',
            );
            setError('');
            return;
          }
          if (!response.ok) return;
          const remote = Entry.parse(await response.json());
          if (
            disposed ||
            identity !== active.current ||
            local !== current.current ||
            pausedRef.current
          )
            return;
          setAccess(remote.access ?? 'owner', remote.owner?.name);
          if (remote.revision === identity.revision) return;
          identity.revision = remote.revision;
          current.current = remote.snapshot;
          lastSaved.current = remote.snapshot;
          replace(remote.snapshot);
          remember({
            access: accessRef.current,
            ...identity,
            snapshot: remote.snapshot,
            savedSnapshot: remote.snapshot,
          });
          setStatus('Synced');
          setError('');
          await refresh();
        });
      queue.current = job;
      void job
        .catch(() => undefined)
        .finally(() => {
          polling = false;
        });
    };
    const timer = setInterval(sync, 1500);
    sync();
    window.addEventListener('focus', sync);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('focus', sync);
    };
  }, [refresh, replace, setAccess, remember, setStatus]);

  useEffect(() => {
    if (initial.error && !snapshot.board) return;
    try {
      remember({
        access: accessRef.current,
        ...active.current,
        snapshot,
        savedSnapshot: lastSaved.current ?? undefined,
      });
    } catch {
      // Report a real external storage failure; this is not derived render state.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setError(
        'Local recovery is unavailable. Keep this tab open until the server save completes.',
      );
    }
    const timer = setTimeout(() => {
      void save().catch(() => undefined);
    }, 350);
    return () => clearTimeout(timer);
  }, [snapshot, save, initial.error, remember]);

  // Saves are serialized, but reads after a save can finish out of order.
  const openRequest = useRef(0);
  const open = useCallback(
    async (id?: string, page?: string | null) => {
      const request = ++openRequest.current;
      setSwitching(true);
      try {
        await save();
        if (request !== openRequest.current) return false;
        const entry = id
          ? await (async () => {
              const response = await boardLibraryApi.read(id, page);
              if (!response.ok) throw new Error('Could not open this board.');
              return Entry.parse(await response.json());
            })()
          : {
              id: crypto.randomUUID(),
              revision: 0,
              snapshot: { board: null, past: [], future: [] } as BoardSnapshot,
            };
        if (request !== openRequest.current) return false;
        active.current = { id: entry.id, revision: entry.revision };
        revealedPage.current = id ? (page ?? null) : null;
        current.current = entry.snapshot;
        lastSaved.current = entry.snapshot;
        let warning = '';
        try {
          remember(entry);
        } catch {
          warning = 'Browser recovery is unavailable; wait for the save to finish before closing.';
        }
        setActiveId(entry.id);
        setAccess(entry.access ?? 'owner', entry.owner?.name);
        replace(entry.snapshot);
        setStatus(id ? (entry.access === 'viewer' ? '' : 'Saved') : '');
        setError(warning);
        return true;
      } catch (e) {
        if (request === openRequest.current)
          setError(e instanceof Error ? e.message : 'Could not switch boards.');
        return false;
      } finally {
        if (request === openRequest.current) setSwitching(false);
      }
    },
    [save, replace, setAccess, remember, setStatus],
  );
  const saveCopy = async () => {
    setSwitching(true);
    try {
      await queue.current.catch(() => undefined);
      // A copy of someone else's board is yours to edit.
      setAccess('owner');
      active.current = { id: crypto.randomUUID(), revision: 0 };
      setActiveId(active.current.id);
      lastSaved.current = null;
      remember({ access: accessRef.current, ...active.current, snapshot: current.current });
      await save();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save a separate copy.');
    } finally {
      setSwitching(false);
    }
  };
  const managing = useRef(false);
  const manage = async (
    action:
      'create' | 'rename' | 'delete' | 'share' | 'template' | 'duplicate' | 'archive' | 'unarchive',
    entry?: z.infer<typeof List>[number],
    title?: string,
    visibility?: BoardVisibility,
    templateId?: string,
    fromRevision?: number,
    collectionId?: string,
  ) => {
    if (managing.current) return false;
    managing.current = true;
    setSwitching(true);
    try {
      await save();
      const isActive = entry?.id === active.current.id;
      const response = await boardLibraryApi.manage(action, entry?.id, {
        ...(action === 'create' && templateId ? { templateId } : {}),
        ...(action === 'create' && collectionId ? { collectionId } : {}),
        ...(action === 'delete'
          ? {}
          : action === 'share'
            ? { visibility }
            : action === 'archive' || action === 'unarchive'
              ? { archived: action === 'archive' }
              : { title }),
        ...(fromRevision === undefined ? {} : { fromRevision }),
        ...(action === 'create'
          ? {}
          : { revision: isActive ? active.current.revision : entry!.revision }),
      });
      if (!response.ok)
        throw new Error((await response.json()).message ?? 'Board operation failed.');
      if (
        action === 'create' ||
        action === 'duplicate' ||
        ((action === 'archive' || action === 'unarchive') && isActive) ||
        (action === 'rename' && isActive) ||
        (action === 'delete' && isActive)
      ) {
        const next =
          action === 'delete'
            ? {
                id: crypto.randomUUID(),
                revision: 0,
                snapshot: { board: null, past: [], future: [] } as BoardSnapshot,
              }
            : Entry.parse(await response.json());
        active.current = { id: next.id, revision: next.revision };
        revealedPage.current = null;
        current.current = next.snapshot;
        lastSaved.current = next.snapshot;
        setActiveId(next.id);
        setAccess('owner');
        replace(next.snapshot);
        remember(next);
        setStatus(action === 'delete' ? '' : 'Saved');
      }
      await refresh();
      setError('');
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Board operation failed.');
      return false;
    } finally {
      managing.current = false;
      setSwitching(false);
    }
  };
  return {
    entries,
    status,
    switching,
    error,
    activeId,
    access,
    owner,
    open,
    save,
    // A later open of the same ID is also a new editing session. A recovery copy
    // changes the ID in place and keeps the current editing session.
    captureSession() {
      const session = active.current;
      return () => active.current === session;
    },
    async ensureSaved() {
      await save(true);
      return active.current.id;
    },
    saveCopy,
    refresh,
    manage,
  };
}
