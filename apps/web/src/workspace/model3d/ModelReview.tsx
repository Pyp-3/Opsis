import { useMemo, useState } from 'react';
import type { ModelProposal, ModelScene } from '@opsis/schema';
import { assemblyMass, properties } from './engineering';
import { bounds, subtract, type Solid } from './geometry';
import { saveModelFile } from './model-files';

export type Review = ModelProposal & { base: ModelScene; prompt: string };
type Inspection = NonNullable<NonNullable<ModelProposal['actions']>['inspect']>;
const fmt = (n: number) => Number(n.toPrecision(6)).toString();

// Suppress roundoff near the origin without rounding tiny masses or volumes.
const coordinate = (n: number) => (Math.abs(n) < 1e-9 ? '0' : fmt(n));

function InspectionResults({ inspect, solids }: { inspect: Inspection; solids: Solid[] }) {
  const group = solids.filter(
    ({ part }) =>
      (!inspect.part || part.id === inspect.part) &&
      (!inspect.assembly || part.assembly === inspect.assembly),
  );
  const items = group.map(properties);
  const first = items[0];
  if (!first) return null;
  const second = solids.find((s) => s.part.id === inspect.distanceTo);
  const total = assemblyMass(items);
  const volume = items.reduce((n, i) => n + i.volume, 0);
  const area = items.reduce((n, i) => n + i.area, 0);
  return (
    <section className="model-calculations" aria-label="Local model calculations">
      <strong>
        {inspect.assembly ?? (inspect.part ? first.part.name : 'Whole model')} · rest pose
      </strong>
      <span>XYZ · {bounds(group).size.map(fmt).join(' × ')} mm</span>
      {second && (
        <span>
          Center distance to {second.part.name} ·{' '}
          {fmt(Math.hypot(...subtract(first.part.position, second.part.position)))} mm
        </span>
      )}
      <span>Surface · {fmt(area)} mm²</span>
      <span>Volume · {fmt(volume / 1000)} cm³</span>
      {items.length === 1 && first.center && (
        <span>Centroid · {first.center.map(coordinate).join(', ')} mm</span>
      )}
      {items.some((i) => !i.volume) ? (
        <span>Empty solid. Check the tool position.</span>
      ) : total ? (
        <>
          <span>Mass · {fmt(total.mass)} kg</span>
          {items.length > 1 && (
            <span>Center of mass · {total.center.map(coordinate).join(', ')} mm</span>
          )}
        </>
      ) : (
        <span>Choose a material for each solid to calculate mass.</span>
      )}
      <small>Local estimates from faceted surfaces. Overlaps count separately.</small>
    </section>
  );
}

function partChanges({ scene, base }: Review) {
  const prior = new Map(base.parts.map((p) => [p.id, p]));
  const labels: string[] = [];
  for (const part of scene.parts) {
    const old = prior.get(part.id);
    if (!old) labels.push('Add ' + part.name);
    else if (JSON.stringify(old) !== JSON.stringify(part)) labels.push('Edit ' + old.name);
    prior.delete(part.id);
  }
  for (const p of prior.values()) labels.push('Remove ' + p.name);
  if (JSON.stringify(base.town) !== JSON.stringify(scene.town))
    labels.push(
      scene.town
        ? (base.town ? 'Edit' : 'Add') + ' town · ' + scene.town.columns + ' × ' + scene.town.rows
        : 'Remove town',
    );
  if (scene.gravity !== base.gravity) labels.push('Change gravity to ' + scene.gravity + ' m/s²');
  if (scene.restitution !== base.restitution)
    labels.push(
      scene.restitution === undefined
        ? 'Disable impacts'
        : 'Impact response · restitution ' + scene.restitution,
    );
  if (!!scene.wireframe !== !!base.wireframe)
    labels.push(scene.wireframe ? 'Show wireframe' : 'Shade solids');
  return labels;
}

export function ModelReview({
  proposal,
  solids,
  stale,
  accept,
  discard,
}: {
  proposal: Review;
  solids: Solid[];
  stale: boolean;
  accept: (changed: boolean) => void;
  discard: () => void;
}) {
  const changes = useMemo(() => partChanges(proposal), [proposal]);
  const [error, report] = useState('');
  const { actions, scene, base } = proposal;
  const modelChange =
    scene.town ||
    base.town ||
    scene.gravity !== base.gravity ||
    scene.restitution !== base.restitution ||
    !!scene.wireframe !== !!base.wireframe;
  const exportable = useMemo(
    () => actions?.exports && solids.every((s) => properties(s).volume > 0),
    [actions, solids],
  );
  return (
    <div role="region" aria-label="Model preview">
      {stale ? (
        <p>The model changed during review. Discard and ask again.</p>
      ) : (
        <>
          <p>{proposal.reply}</p>
          {proposal.scene.town && (
            <p>
              {proposal.scene.town.columns * proposal.scene.town.rows} buildings ·{' '}
              {proposal.scene.town.vehicles} cars · {proposal.scene.town.packets} packets per tick ·
              {proposal.scene.town.crossings === 'bridge'
                ? 'One bridge'
                : 'Crossings ' + proposal.scene.town.crossings}
              . Calculations and exports cover individual solids only.
            </p>
          )}
          {changes.length > 0 && (
            <details className="model-changes">
              <summary>
                {changes.length} {modelChange ? 'model' : 'part'}{' '}
                {changes.length === 1 ? 'change' : 'changes'}
              </summary>
              <ul>
                {changes.map((label, index) => (
                  <li key={index}>{label}</li>
                ))}
              </ul>
            </details>
          )}
          {actions?.inspect && <InspectionResults inspect={actions.inspect} solids={solids} />}
        </>
      )}
      <div className="model-row">
        <button className="primary" disabled={stale} onClick={() => accept(changes.length > 0)}>
          {stale || changes.length ? 'Apply model' : 'Done'}
        </button>
        <button onClick={discard}>Discard preview</button>
        {!stale &&
          actions?.exports?.map((format) => (
            <button
              key={format}
              disabled={!exportable}
              onClick={() => {
                report('');
                void saveModelFile(solids, format).catch(() =>
                  report('Could not save the model file.'),
                );
              }}
            >
              Save {format.toUpperCase()}
            </button>
          ))}
      </div>
      {!stale && actions?.exports && (
        <small>Files use the preview at rest. Saving a file leaves the board unchanged.</small>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
