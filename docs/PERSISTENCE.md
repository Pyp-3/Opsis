# Persistence, history and recovery

These operations work with both the Fastify development API and the Go desktop
host. Both use the same versioned SQLite migrations. Existing boards, accounts,
templates, sessions, keys, deletion tombstones and legacy tables stay in place.
Migrations run transactionally and are recorded in `schema_migrations`; a database
with an unknown migration version requires a newer application.

## Organize and recover boards

In **Manage boards**, each board has **Duplicate**, **Archive/Unarchive**, and
**Revision history** actions, alongside rename, template, sharing and deletion.

- Duplicate copies the saved diagram, positions, ports and appearance into an
  independent private board with fresh undo/redo history. Pending edits to the
  current board are saved first; a stale source revision requires a refresh.
- Archive hides a board from My boards, home-page recent boards and public viewers.
  The owner can find and open it under **Archive**. It retains its content and
  history; unarchiving restores its previous sharing setting. Archiving advances
  the persistence revision, so stale tabs cannot undo it with a save.
- Revision history lists saves newest first, in pages of 50. Select a revision to
  inspect its concepts and relationships, then **Restore … as private copy** to
  open the original layout. The source board is unchanged. Historical revisions
  are owner-only, even for public boards.

### Interrupted saves and private favorites

The workspace checks this account's tab recovery snapshot against the last acknowledged
snapshot before it starts autosave, polling or board-link navigation. If the edits already
reached the server, the matching snapshot opens without prompting. Otherwise a
[recovery review](USER-GUIDE.md#review-unsaved-changes) compares the current board with
the local one. History is summarized by counts. Resuming still uses revision-checked saves.
If the saved revision advanced, or the board disappeared, recovery uses a fresh private ID
and retains the tab's undo and redo history. Ordinary live conflict handling stays in place.

The validated `favorite-boards` account setting holds up to 100 unique board IDs. No titles
or board content are copied into preferences. Each star change reads the latest setting
before updating it. Simultaneous writes from different devices can still race. Favorites
are absent from board exports and history. Archiving leaves the star in place for later.

### Collections

Collections are private folders that group your own boards in **Manage boards →
My boards**. Use **New collection**, then the folder action on a board card
(**Move … to a collection**) to file it; the chips above the list filter by
**All boards**, **Unfiled**, or one collection. While a collection is selected,
new boards are created inside it. A board belongs to at most one collection.
**Select boards** files several shown boards together (one filing request per
board; one that fails, for example because it was deleted elsewhere, is reported
and the others stay moved). Agents can file boards with the MCP tools
`opsis_list_collections`, `opsis_create_collection` and `opsis_file_board`; only
the owner can file a board.

- Filing is organization, not an edit: it does not advance the board's revision,
  change its update time or add an undo step, so it cannot conflict with an open
  canvas or another tab.
- Collections are per account. Names are unique per account ignoring case, 1–60
  characters, with up to 100 collections. Other accounts, editors and public
  viewers never see your collections; shared or public boards appear unfiled to them.
- A duplicate is filed beside its source. Archived boards keep their collection
  and return to it when unarchived.
- Deleting a collection never deletes boards: its boards return to **Unfiled**.
- Collections are stored in SQLite (`board_collections` and
  `boards_v2.collection_id`, migration 3), so they are included in full-database
  backups. A filed board's JSON export names its collection in a top-level
  `collection` field beside the board document (the document itself is unchanged).
  Importing it files the new board in the importer's collection of that name,
  matched without regard to case, creating one if needed. Collections travel by name
  because ids differ between accounts.

### Tags and smart collections

Use **Edit tags** on a board card to give it up to 10 comma-separated tags (1–30
characters, case-insensitive). **Filter by tag** narrows My boards. Tags are private
to the owner, are copied with a duplicate and are removed with the board.

**New smart collection** saves a named rule instead of a list: has all/any of some
tags, sharing, collection (or Unfiled), updated within N days, the agent that made
it, and title text. Every filled condition must hold. Smart collections appear as
chips beside collections, never move or change boards, and up to 50 are kept per
account. Like filing, tagging does not change a board's revision, update time or
undo history. Tables: `board_tags` and `smart_collections` (migration 5).

### Info pictures

Pictures in a page's Info are stored once, outside the board document, named by the
SHA-256 of their bytes (`board_images`, migration 7). `board_image_refs` records which
boards may show each picture: an upload records it for that board, and every save, copy,
restored revision and collection import records the pictures its document (including its
undo history) shows, if they are already stored. References are never removed while the
board exists, so undo and restored revisions keep their pictures; deleting a board removes
its references and then any picture no remaining board shows and no template names. Both
hosts accept only PNG, JPEG and WebP (checked by signature, at most 2 MB and 2,400 pixels a
side, up to 200 per board) and serve them with their checked type, `nosniff` and a
sandboxing content policy to anyone who may read the board. Pictures are in full-database
backups. Collection bundles and board files carry the pictures their pages show (`images`:
id, type and base64 data beside the boards). Importing sends the boards first, then uploads
each picture to every imported board that shows it, through the same checks as any upload; a
picture whose bytes do not hash to its id is skipped.

The revision archive starts with the saved state present when the migration is
installed and records subsequent successful content saves and archive changes.
It cannot reconstruct older saves that were never retained. Undo/redo stays
bounded to 40 entries; the separate revision archive has no automatic expiration.
Each archive entry stores the diagram once, without another copy of its undo stack.
Frequent saves of large diagrams will increase database size.

Permanent board deletion removes its current state, undo/redo and archived
revisions. A deletion tombstone remains to reject stale-tab resurrection.
Templates copied from that board remain independent. Database backups and exported
files are not changed by deletion; keep or remove those separately. There is no
scheduled backup, automatic backup pruning, or hosted cross-device sync.

## Full-database backup and restore

For the Linux desktop executable, choose a new backup filename:

```sh
./opsis --backup-database /absolute/path/opsis-backup.sqlite
```

This reads the database selected by `OPSIS_DATA_DIR` / `OPSIS_DB_PATH`, including
committed WAL writes. It can run while the desktop is open; it does not open a window.
Wait for **Saved** first: unsaved browser recovery is not part of SQLite.

Restore into a **new profile**, leaving the original intact:

```sh
OPSIS_DATA_DIR=/absolute/path/new-profile ./opsis --import-database /absolute/path/opsis-backup.sqlite
OPSIS_DATA_DIR=/absolute/path/new-profile ./opsis
```

For browser development, from the repository, use absolute paths:

```sh
pnpm database backup /absolute/path/opsis.sqlite /absolute/path/opsis-backup.sqlite
pnpm database restore /absolute/path/opsis-backup.sqlite /absolute/path/restored.sqlite
OPSIS_DB_PATH=/absolute/path/restored.sqlite pnpm dev
```

Backup/restore checks SQLite integrity and creates a consistent snapshot, rather
than copying only the main file of a live WAL database. The destination database
and its WAL/SHM sidecars must not already exist. Files are published without
overwriting existing data; source databases are unchanged. A failed copy does not
replace your database. Existing imports remain supported by `--import-database`.

Backups contain every account's boards and credential records, including password
hashes, sessions and agent-key hashes. Protect the backup as you would the original
database. POSIX backups are created with owner-only permissions; on Windows protect
the containing directory with your account's filesystem permissions. Restoring an
older backup restores its session/key state too, including any keys revoked after
that snapshot; revoke those keys again before using that restored profile.

Backups are manual and retained until you delete them. Keep dated copies on a
separate device and periodically restore to a new profile to check them. A backup
is a recovery snapshot, not a merge: restoring does not combine newer changes from
the original database. Portable per-board JSON exports remain available and do not
contain accounts, credentials or the long-term revision archive.

## Nested library collections

Migration 8 preserves existing collections as top-level containers and adds a nullable
parent id. Collections remain private to their owner, contain direct boards and child
collections, and require case-insensitive unique names among siblings. A board still
has exactly one filing location; moves never edit its document, revision or history.
Both API hosts use the same pure hierarchy validation to reject cycles and foreign
parents. The library offers a collapsible list, breadcrumbs, path search, parent
selection at creation and explicit collection/board move controls.

Deleting a collection unfiles its direct boards and promotes child collections to
its parent while preserving their boards. If a promoted child's name conflicts with
a sibling, deletion returns a conflict without changing anything; move or rename
that child explicitly first. Sharing, smart rules, counts, usage and collection
bundles continue to apply to direct members. Sharing does not inherit through the
tree. Bundles and named board-file imports remain private copies into root
collections; they do not transport the container hierarchy. Database backups keep
the complete hierarchy. Existing document and bundle versions remain unchanged.

## Verification

- Fastify persistence tests cover legacy migration, reopening, live WAL backup and
  restore, archived states, preserved legacy tables/templates/tombstones, ownership,
  stale copies/writes, revision pagination beyond 40 undo entries and deletion.
- Native tests exercise the same migration catalogue, archived-board privacy,
  independent copies, revision restoration and live database snapshots.
- Browser coverage exercises duplication, archive across reload, revision preview,
  restore-as-copy and unarchive against both API hosts.
- Both hosts test collection privacy, case-insensitive names, filing at creation,
  unchanged revisions when filing, copies filed beside their source and deletion
  that ungroups boards. Browser coverage files boards, filters across reload and
  deletes a collection while keeping its boards.
