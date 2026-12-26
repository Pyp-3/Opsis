import { lazy, Suspense, useState } from 'react';
import { hasModel, visibleDrawings, type BoardDocument, type ModelScene } from '@opsis/schema';

const View = lazy(() => import('./model3d/CanvasViewport'));

export function CanvasModel(props: { scene: ModelScene; seconds?: number; partId: string | null }) {
  return (
    <Suspense fallback={<p role="status">Loading 3D canvas…</p>}>
      <View {...props} />
    </Suspense>
  );
}

/** Let mixed pages keep both media; the Model tab remains the editing workspace. */
export function PageModel({ board }: { board: BoardDocument }) {
  const [show, setShow] = useState(false);
  if (!board.model3d || !hasModel(board.model3d)) return null;
  const mixed = !!(board.nodes.length || visibleDrawings(board).length);
  return (
    <>
      {mixed && (
        <button className="canvas-model-switch" aria-pressed={show} onClick={() => setShow(!show)}>
          {show ? 'Show 2D' : 'Show 3D'}
        </button>
      )}
      {(!mixed || show) && <CanvasModel scene={board.model3d} partId={null} />}
    </>
  );
}
