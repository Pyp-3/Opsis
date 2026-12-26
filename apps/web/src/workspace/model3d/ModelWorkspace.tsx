import { ImpactEditor, ElasticityEditor } from './ResponseEditors';
import { LoadEditor } from './LoadEditor';
import { TownPanel } from './TownPanel';
import { EngineeringPanel } from './EngineeringPanel';
import { sceneSolids } from './loads';
import { useMemo, useState } from 'react';
import { SolidTools } from './SolidTools';
import { Pentagon, Box, Cylinder, Orbit, Trash2 } from 'lucide-react';
import {
  createEmptyBoard,
  DEFAULT_TOWN,
  MAX_MODEL_PARTS,
  MAX_MESH_FACES,
  ModelSceneSchema,
  modelPart,
  removeModelPart,
  resolvedSize,
  setModelPart,
  type BoardDocument,
  type ModelPart,
  type ModelScene,
  type Vector3,
} from '@opsis/schema';
import { AssemblyTools, Measurements } from './AssemblyTools';
import { ModelAssistant, type ModelAgents } from './ModelAssistant';
import type { Review } from './ModelReview';
import { Mechanism, JointEditor } from './Mechanism';
import './model.css';

const empty: ModelScene = { version: 1, parts: [] };
function initialSelection(scene: ModelScene) {
  const focus =
    scene.parts.find((p) => p.joint?.responsive) ?? scene.parts.find((p) => p.elasticity);
  return focus?.id ?? scene.parts[0]?.id ?? null;
}

export function ModelWorkspace({
  agents,
  board,
  editable,
  commit,
  undo,
  redo,
}: {
  agents?: ModelAgents;
  board: BoardDocument | null;
  editable: boolean;
  commit?: (next: BoardDocument) => void;
  undo?: (() => void) | null;
  redo?: (() => void) | null;
}) {
  const scene = board?.model3d ?? empty;
  const [selection, select] = useState<string | null>(() => initialSelection(scene));

  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Review | null>(null);
  const current = editable && preview?.base === scene ? preview : null;
  const visible = current?.scene ?? scene;
  const initialTime = current?.actions?.simulateAt;
  const part = visible.parts.find((p) => p.id === selection);
  const size = part && resolvedSize(part, visible.parts);
  const [spread, setSpread] = useState(0);
  const separation = current?.actions?.explode ?? spread;
  const solids = useMemo(() => sceneSolids(visible), [visible]);
  function change(next: ModelScene) {
    if (!editable || !commit) return;
    const checked = ModelSceneSchema.safeParse(next);
    if (!checked.success) {
      setError(checked.error.issues[0]?.message ?? 'Invalid part.');
      return;
    }
    setError('');
    commit({ ...(board ?? createEmptyBoard('3D model', 'demo')), model3d: checked.data });
  }
  function update(next: ModelPart, gravity = scene.gravity) {
    try {
      change(setModelPart({ ...scene, gravity }, next));
      select(next.id);
    } catch (reason) {
      if (
        reason instanceof Error &&
        'issues' in reason &&
        Array.isArray(reason.issues) &&
        reason.issues[0]?.code === 'custom'
      ) {
        setError(reason.issues[0].message);
        return;
      }
      setError('Check the part name and measurements. Lengths must be 0.01 to 100,000 mm.');
    }
  }
  return (
    <div className="model-workspace">
      <div className="model-main">
        <div className="model-bar">
          {editable && !preview ? (
            <>
              {(
                [
                  ['box', Box],
                  ['cylinder', Cylinder],
                  ['sphere', Orbit],
                  ['extrusion', Pentagon],
                ] as const
              ).map(([name, Icon]) => (
                <button
                  key={name}
                  disabled={scene.parts.length >= MAX_MODEL_PARTS}
                  onClick={() => update(modelPart(crypto.randomUUID(), name, scene.parts.length))}
                >
                  <Icon size={16} />
                  Add {name}
                </button>
              ))}
              {!scene.town && (
                <button onClick={() => change({ ...scene, wireframe: true, town: DEFAULT_TOWN })}>
                  Add town
                </button>
              )}
              <button disabled={!undo} onClick={() => undo?.()}>
                Undo
              </button>
              <button disabled={!redo} onClick={() => redo?.()}>
                Redo
              </button>
            </>
          ) : (
            <span>{editable ? 'Model preview' : 'View only'}</span>
          )}
          {solids.length > 1 && (
            <label className="model-row">
              Explode{' '}
              <input
                type="range"
                value={separation}
                min="0"
                max="100"
                onChange={(e) => {
                  const value = e.target.valueAsNumber;
                  if (current?.actions?.explode !== undefined)
                    setPreview({ ...current, actions: { ...current.actions, explode: value } });
                  else setSpread(value);
                }}
              />
            </label>
          )}
        </div>
        <Mechanism
          scene={visible}
          onWireframe={
            editable && !preview ? (wireframe) => change({ ...scene, wireframe }) : undefined
          }
          key={current ? 'proposal' : String(solids.some((s) => s.part.joint))}
          initialTime={initialTime}
          solids={solids}
          separation={separation}
          analyze={current?.actions?.analyze}
          selected={part?.id ?? null}
          select={select}
        />
        {editable && agents && (
          <ModelAssistant
            agents={agents}
            scene={scene}
            selected={part?.id ?? null}
            solids={solids}
            proposal={preview}
            review={setPreview}
            apply={(next, attached) => {
              change(next);
              select(
                attached ?? next.parts.find((p) => p.id === part?.id)?.id ?? initialSelection(next),
              );
            }}
          />
        )}
      </div>
      <aside className="model-inspector" aria-label="Model properties">
        {visible.town && (
          <TownPanel
            key={JSON.stringify(visible.town)}
            town={visible.town}
            edit={
              editable && !preview
                ? (town) => {
                    const next = { ...scene };
                    if (town) next.town = town;
                    else delete next.town;
                    change(next);
                  }
                : null
            }
          />
        )}
        <EngineeringPanel
          solids={solids}
          selected={part?.id ?? null}
          add={editable && !preview && visible.parts.length < MAX_MODEL_PARTS ? update : null}
          remaining={
            MAX_MESH_FACES - visible.parts.reduce((n, p) => n + (p.mesh?.faces.length ?? 0), 0)
          }
        />
        {visible.parts.some((p) => p.joint?.kind === 'slider' && p.joint.responsive) && (
          <ImpactEditor scene={visible} change={editable && !preview ? change : null} />
        )}
        <h2>
          Parts{' '}
          <small>
            {visible.parts.length} / {MAX_MODEL_PARTS}
          </small>
        </h2>
        <div className="model-parts">
          {visible.parts.map((p) => (
            <button key={p.id} aria-pressed={p.id === part?.id} onClick={() => select(p.id)}>
              <span style={{ background: p.color }} />
              {p.name}
            </button>
          ))}
        </div>
        {!!solids.length && <Measurements part={part} solids={solids} />}
        {solids.some((s) => !s.faces.length) && (
          <p role="status">Empty result. Move the tool or release it.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {part && (
          <fieldset key={part.id} disabled={!editable || !!preview}>
            <legend>Part properties</legend>
            <label>
              Name
              <input
                key={part.name}
                maxLength={64}
                defaultValue={part.name}
                onBlur={(e) => {
                  const name = e.currentTarget.value.trim();
                  if (name && name !== part.name) update({ ...part, name });
                  else e.currentTarget.value = part.name;
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
            </label>
            <label>
              Color
              <input
                type="color"
                defaultValue={part.color}
                key={part.color}
                onBlur={(e) => update({ ...part, color: e.currentTarget.value })}
              />
            </label>
            {(['size', 'position', 'rotation'] as const).map((key) => (
              <div key={key} className="model-vector">
                <strong>
                  {
                    {
                      size: 'Dimensions · mm',
                      position: 'Center · mm',
                      rotation: 'Rotation · degrees',
                    }[key]
                  }
                </strong>
                {([0, 1, 2] as const).map((i) => (
                  <label key={i}>
                    {'XYZ'[i]}
                    <input
                      type="number"
                      aria-label={`${key} ${'XYZ'[i]}`}
                      disabled={key === 'size' && part.link?.axis === 'XYZ'[i]}
                      key={key === 'size' ? size?.[i] : part[key][i]}
                      step="any"
                      min={key === 'size' ? 0.01 : -100000}
                      max={100000}
                      defaultValue={key === 'size' ? size?.[i] : part[key][i]}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur();
                      }}
                      onBlur={(e) => {
                        const el = e.currentTarget;
                        if (!el.validity.valid || !Number.isFinite(el.valueAsNumber)) {
                          el.value = String(part[key][i]);
                          setError('Enter a valid measurement.');
                          return;
                        }
                        const next: Vector3 = [...part[key]];
                        next[i] = el.valueAsNumber;
                        if (next[i] !== part[key][i]) update({ ...part, [key]: next });
                      }}
                    />
                  </label>
                ))}
              </div>
            ))}
            <SolidTools part={part} parts={visible.parts} update={update} />
            {!visible.parts.some((p) => p.operation?.tool === part.id) && (
              <>
                <JointEditor key={JSON.stringify(part.joint)} part={part} update={update} />
                <LoadEditor part={part} gravity={visible.gravity} save={update} />
                {part.shape === 'box' &&
                  !part.operation &&
                  !part.joint &&
                  part.rotation.every((angle) => !angle) && (
                    <ElasticityEditor part={part} update={update} />
                  )}
              </>
            )}
            <AssemblyTools part={part} scene={visible} update={update} change={change} />
            {editable && !preview && (
              <button
                onClick={() => {
                  const next = removeModelPart(scene, part.id);
                  if (!next.parts.some((p) => p.joint)) delete next.restitution;
                  change(next);
                }}
              >
                <Trash2 size={14} />
                Delete part
              </button>
            )}
          </fieldset>
        )}
      </aside>
    </div>
  );
}
