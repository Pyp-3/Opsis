import { type BoardSnapshot } from '@opsis/schema';
import { z } from 'zod';
import { restoreBoard } from './model';
import { BoardEntrySchema } from './board-library-api';

const RECOVERY_BASE = 'opsis:library-recovery:v1';
/** Recovery copies are kept per account, so people sharing a browser never see each other's. */
let RECOVERY = RECOVERY_BASE;
let scoped = false;
export function setRecoveryScope(userId: string) {
  RECOVERY = `${RECOVERY_BASE}:${userId}`;
  scoped = true;
}
export function writeRecovery(value: unknown) {
  const text = JSON.stringify(value);
  // A per-tab copy prevents another tab from replacing unsaved recovery data.
  let saved = false;
  for (const storage of [sessionStorage, localStorage]) {
    try {
      storage.setItem(RECOVERY, text);
      saved = true;
    } catch {
      /* Try the other store. */
    }
  }
  if (!saved) throw new Error('Browser recovery storage is full or unavailable.');
}
export type RecoveryEntry = z.infer<typeof BoardEntrySchema> & {
  error: string;
  legacyImport?: true;
};

export function needsRecoveryReview(entry: RecoveryEntry) {
  if (entry.error || entry.legacyImport || entry.access === 'viewer') return false;
  const { board, past, future } = entry.snapshot;
  if (!entry.revision) return !!board || !!past.length || !!future.length;
  // A freshly opened board can have a revision but no separate baseline yet.
  return (
    !!entry.savedSnapshot && JSON.stringify(entry.snapshot) !== JSON.stringify(entry.savedSnapshot)
  );
}

export function restoreLibrary(): RecoveryEntry {
  try {
    const raw = sessionStorage.getItem(RECOVERY) ?? localStorage.getItem(RECOVERY);
    if (raw) return { ...BoardEntrySchema.parse(JSON.parse(raw)), error: '' };
    // Importing a pre-library board starts a new save, not an interrupted one.
    // A signed-in account must never adopt another browser user's legacy board.
    const board = scoped ? null : restoreBoard();
    return {
      id: crypto.randomUUID(),
      revision: 0,
      ...(board ? { legacyImport: true as const } : {}),
      snapshot: { board, past: [], future: [] },
      error: '',
    };
  } catch {
    return {
      id: crypto.randomUUID(),
      revision: 0,
      snapshot: { board: null, past: [], future: [] } as BoardSnapshot,
      error:
        'Saved recovery data could not be read. It has not been overwritten. Import a backup to continue.',
    };
  }
}
