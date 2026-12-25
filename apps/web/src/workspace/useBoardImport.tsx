import { LegacyBatchReview } from './LegacyBatchReview';
import { importBoard } from './migration';
import { fileIntoCollectionNamed, splitBoardFile } from './board-file';
import { restoreBundledImages } from './info-images';
import { useRef, useState } from 'react';
import {
  LegacyBundleSchema,
  boardFromText,
  type BundledImage,
  type BoardDocument,
} from '@opsis/schema';
import type { useBoardLibrary } from './useBoardLibrary';

// Keep an unfinished review when navigating away from the canvas and back.
export function useBoardImport(
  library: Pick<ReturnType<typeof useBoardLibrary>, 'open' | 'refresh' | 'ensureSaved'>,
  working: boolean,
  setError: (message: string) => void,
  onImport: (board: BoardDocument) => void,
) {
  const [legacyBundle, setLegacyBundle] = useState<{
    id: string;
    data: ReturnType<typeof LegacyBundleSchema.parse>;
  } | null>(null);
  const [importPreview, setImportPreview] = useState<BoardDocument | null>(null);
  // The collection an imported board file names; the new board is filed there.
  const [importCollection, setImportCollection] = useState<string | null>(null);
  // The pictures an imported board file carries, uploaded again once the board is saved.
  const [importImages, setImportImages] = useState<BundledImage[]>([]);
  const importInput = useRef<HTMLInputElement>(null);
  return {
    chooseFile: () => importInput.current?.click(),
    review: (
      <>
        <input
          ref={importInput}
          type="file"
          accept=".json,.txt,.md,application/json,text/plain,text/markdown"
          hidden
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              // Files carry their pictures; only the board itself is sent in one request.
              if (file.size > 120_000_000) throw new Error('This file is too large.');
              const text = await file.text();
              if (/\.json$/i.test(file.name)) {
                const bundle = LegacyBundleSchema.safeParse(JSON.parse(text));
                if (bundle.success) {
                  setLegacyBundle({ id: crypto.randomUUID(), data: bundle.data });
                  setImportPreview(null);
                  setError('');
                  return;
                }
              }
              const parsed = /\.(txt|md)$/i.test(file.name)
                ? null
                : splitBoardFile(JSON.parse(text));
              const next = parsed
                ? await importBoard(parsed.board)
                : boardFromText(text, file.name);
              setImportPreview(next);
              setImportCollection(parsed?.collection ?? null);
              setImportImages(parsed?.images ?? []);
              setLegacyBundle(null);
              setError('');
            } catch {
              setError(
                'Could not import this file. Use a v2/legacy JSON board or plain text/Markdown with up to 50 sections and 100,000 characters. Your canvas is unchanged.',
              );
            }
          }}
        />
        {legacyBundle && (
          <LegacyBatchReview
            key={legacyBundle.id}
            bundle={legacyBundle.data}
            onClose={() => setLegacyBundle(null)}
            onSaved={library.refresh}
          />
        )}
        {importPreview && (
          <section className="import-preview" aria-label="Import review">
            <h2>Review import: {importPreview.title}</h2>
            <p>{importPreview.description}</p>
            <p>
              {importPreview.nodes.length} concepts · {importPreview.edges.length} relationships.
              Original file remains unchanged.
            </p>
            {importCollection && (
              <p>Files into your “{importCollection}” collection, creating it if needed.</p>
            )}
            <ul>
              {importPreview.nodes.map((node) => (
                <li key={node.id}>
                  <strong>{node.label}</strong>
                  <p>{node.summary}</p>
                </li>
              ))}
            </ul>
            <button
              disabled={working}
              onClick={async () => {
                if (!(await library.open())) return;
                onImport(importPreview);
                setImportPreview(null);
                if (importImages.length) {
                  const restored = await library
                    .ensureSaved()
                    .then((id) =>
                      restoreBundledImages([{ boardId: id, board: importPreview }], importImages),
                    )
                    .catch(() => ({ restored: 0, failed: importImages.length }));
                  setImportImages([]);
                  if (restored.failed)
                    setError(
                      `Imported the board, but ${restored.failed} of its pictures could not be added.`,
                    );
                }
                if (!importCollection) return;
                try {
                  await fileIntoCollectionNamed(await library.ensureSaved(), importCollection);
                  await library.refresh();
                } catch (e) {
                  setError(
                    `Imported the board, but could not file it into “${importCollection}”. ${
                      e instanceof Error ? e.message : ''
                    }`.trim(),
                  );
                }
              }}
            >
              Import as new board
            </button>
            <button onClick={() => setImportPreview(null)}>Discard import</button>
          </section>
        )}
      </>
    ),
  };
}
