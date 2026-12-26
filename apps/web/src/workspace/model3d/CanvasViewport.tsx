import { useMemo, useState } from 'react';
import type { ModelScene } from '@opsis/schema';
import { ModelViewport } from './ModelViewport';
import { buildSolids } from './solids';
import { bounds } from './geometry';
import { displacement, motionBounds, pose } from './motion';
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
  const solids = useMemo(() => buildSolids(scene.parts), [scene.parts]);
  const moving = seconds !== undefined;
  const frame = useMemo(
    () => (moving ? motionBounds(solids, 'sweep') : bounds(solids)),
    [moving, solids],
  );
  const display = useMemo(() => pose(solids, seconds ?? 0), [solids, seconds]);
  const mover = solids.find((s) => s.part.joint && (!partId || s.part.id === partId))?.part;
  const joint = mover?.joint;
  return (
    <div className="model-workspace canvas-model" aria-label="3D canvas" role="region">
      <ModelViewport
        seconds={seconds ?? 0}
        scene={scene}
        solids={display}
        selected={partId ?? selected}
        select={select}
        frame={frame}
      />
      {joint && seconds !== undefined && (
        <div className="motion-readout">
          {mover.name} · {displacement(joint, seconds).position.toFixed(1)}
          {joint.kind === 'hinge' || joint.kind === 'motor' ? '°' : ' mm'}
        </div>
      )}
    </div>
  );
}
