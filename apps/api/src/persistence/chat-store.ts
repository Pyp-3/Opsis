import type Database from 'better-sqlite3';
import type { BoardChatThread } from '@opsis/schema';

export class ChatStore {
  constructor(private readonly sqlite: Database.Database) {}
  listChatThreads(userId: string, boardId: string) {
    const rows = this.sqlite
      .prepare(
        'SELECT document,revision,updated_at AS updatedAt FROM board_chat_threads WHERE user_id=? AND board_id=? ORDER BY updated_at DESC',
      )
      .all(userId, boardId) as { document: string; revision: number; updatedAt: number }[];
    return rows.map(({ document, ...metadata }) => ({
      ...(JSON.parse(document) as BoardChatThread),
      ...metadata,
    }));
  }

  saveChatThread(userId: string, boardId: string, thread: BoardChatThread, revision: number) {
    return this.sqlite.transaction(() => {
      const threads = this.listChatThreads(userId, boardId);
      const before = threads.find((item) => item.id === thread.id);
      if ((before?.revision ?? 0) !== revision) return 'conflict' as const;
      if (!before && threads.length >= 30) return 'limit' as const;
      if (before && (before.agent !== thread.agent || before.model !== thread.model))
        return 'conflict' as const;
      const updatedAt = Date.now();
      this.sqlite
        .prepare(
          'INSERT INTO board_chat_threads VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,board_id,id) DO UPDATE SET document=excluded.document,revision=excluded.revision,updated_at=excluded.updated_at',
        )
        .run(userId, boardId, thread.id, JSON.stringify(thread), revision + 1, updatedAt);
      return { ...thread, revision: revision + 1, updatedAt };
    })();
  }

  deleteChatThread(userId: string, boardId: string, id: string) {
    this.sqlite
      .prepare('DELETE FROM board_chat_threads WHERE user_id=? AND board_id=? AND id=?')
      .run(userId, boardId, id);
  }
}
