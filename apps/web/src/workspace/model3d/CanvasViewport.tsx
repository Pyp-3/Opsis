import { unresolved } from './impacts';
import { useMemo, useState } from 'react';
import type { ModelScene } from '@opsis/schema';
import { ModelViewport } from './ModelViewport';
import { sceneSolids } from './loads';
import { bounds } from './geometry';
import { readingAt, motionBounds } from './motion';
import './model.css';

export default function CanvasViewport({
  scene,
  seconds,
  partId,
}: {
  scene: ModelScene;
  seconds?: number;
  partId: string | null;
}) {
  const [selected, select] = useState<string | null>(null);
  const solids = useMemo(() => sceneSolids(scene), [scene]);
  const moving = seconds !== undefined;
  const frame = useMemo(
    () => (moving ? motionBounds(solids, 'sweep') : bounds(solids)),
    [moving, solids],
  );
  const mover = solids.find((s) => s.part.joint && (!partId || s.part.id === partId));
  const joint = mover?.part.joint;
  const impacts =
    mover?.impact && seconds !== undefined
      ? new Set(mover.impact.events.filter((e) => e.seconds <= seconds).map((e) => e.seconds)).size
      : undefined;
  return (
    <div className="model-workspace canvas-model" aria-label="3D canvas" role="region">
      <ModelViewport
        seconds={seconds ?? 0}
        scene={scene}
        solids={solids}
        selected={partId ?? selected}
        select={select}
        frame={frame}
      />
      {joint && seconds !== undefined && (
        <div className="motion-readout">
          {mover.part.name} · {readingAt(mover, seconds)?.position.toFixed(1)}
          {joint.kind === 'hinge' || joint.kind === 'motor' ? '°' : ' mm'}
          {unresolved(mover, seconds)
            ? ' · Solver limit'
            : impacts !== undefined && ' · ' + impacts + (impacts === 1 ? ' impact' : ' impacts')}
        </div>
      )}
    </div>
  );
}
