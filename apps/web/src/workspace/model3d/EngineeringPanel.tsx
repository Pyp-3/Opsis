import { useMemo, useState } from 'react';
import { MAX_MESH_FACES, type ModelPart } from '@opsis/schema';
import { saveBlob } from '../../desktop';
import { assemblyMass, billOfMaterials, properties } from './engineering';
import { writeGLB } from './glb';
import { MAX_CAD_BYTES, readCAD, writeDXF, writeSTL } from './cad';
import type { Solid } from './geometry';

const fmt = (v: number) => Number(v.toPrecision(6)).toString();
export function EngineeringPanel({
  solids,
  selected,
  add,
  remaining,
}: {
  solids: Solid[];
  selected: string | null;
  add: ((part: ModelPart) => void) | null;
  remaining: number;
}) {
  const [error, report] = useState('');
  const [pending, stage] = useState<ModelPart | null>(null);
  const [busy, loading] = useState(false);
  const items = useMemo(() => solids.map(properties), [solids]);
  const total = assemblyMass(items);
  const current = items.find((i) => i.part.id === selected);
  async function open(file: File) {
    loading(true);
    report('');
    stage(null);
    try {
      if (file.size > MAX_CAD_BYTES) throw new Error('Import a file up to 2 MiB.');
      const part = readCAD(await file.arrayBuffer(), file.name, crypto.randomUUID());
      if (part.mesh!.faces.length > remaining)
        throw new Error('Only ' + remaining + ' triangles remain on this page.');
      stage(part);
    } catch (e) {
      report(e instanceof Error ? e.message : 'Unable to open mesh.');
    } finally {
      loading(false);
    }
  }
  async function download(format: 'stl' | 'dxf' | 'glb' | 'csv') {
    report('');
    try {
      const data = {
        stl: () => new Blob([writeSTL(solids)], { type: 'model/stl' }),
        dxf: () => new Blob([writeDXF(solids)], { type: 'image/vnd.dxf' }),
        glb: () => new Blob([writeGLB(solids)], { type: 'model/gltf-binary' }),
        csv: () => new Blob([billOfMaterials(items)], { type: 'text/csv;charset=utf-8' }),
      }[format]();
      await saveBlob(data, format === 'csv' ? 'opsis-parts.csv' : 'opsis-model.' + format);
    } catch {
      report('Could not save the model file.');
    }
  }
  return (
    <details className="model-engineering">
      <summary>Engineering &amp; CAD</summary>
      <div className="model-stack">
        {current && (
          <section aria-label="Part calculations">
            <strong>{current.part.name} · rest pose</strong>
            <div>Surface · {fmt(current.area)} mm²</div>
            <div>Volume · {fmt(current.volume / 1000)} cm³</div>
            {current.mass !== null && <div>Part mass · {fmt(current.mass)} kg</div>}
            {current.center && <div>Centroid · {current.center.map(fmt).join(', ')} mm</div>}
          </section>
        )}
        {!!items.length && (
          <>
            {total ? (
              <section>
                <strong>Total mass · {fmt(total.mass)} kg</strong>
                <div>Center of mass · {total.center.map(fmt).join(', ')} mm</div>
              </section>
            ) : (
              <span>Choose a material for every solid to estimate total mass.</span>
            )}
            <small>
              Estimates use faceted surfaces at rest. Overlapping parts count separately.
            </small>
            <div className="model-row">
              {(['stl', 'dxf', 'glb', 'csv'] as const).map((format) => (
                <button
                  key={format}
                  disabled={items.some((i) => !i.volume)}
                  onClick={() => void download(format)}
                >
                  {format === 'csv' ? 'Parts CSV' : format.toUpperCase()}
                </button>
              ))}
            </div>
          </>
        )}
        {add && (
          <>
            <label>
              Import STL or DXF · mm
              <input
                type="file"
                accept=".stl,.dxf"
                disabled={busy || remaining === 0}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void open(file);
                }}
              />
            </label>
            <small>
              Closed mesh · {remaining} of {MAX_MESH_FACES} triangles available
            </small>
            {pending && (
              <div className="model-stack">
                <strong>{pending.name}</strong>
                <span>
                  {pending.mesh?.faces.length} triangles · {pending.size.map(fmt).join(' × ')} mm
                </span>
                <button
                  disabled={(pending.mesh?.faces.length ?? 0) > remaining}
                  onClick={() => {
                    add(pending);
                    stage(null);
                  }}
                >
                  Add mesh
                </button>
                <button onClick={() => stage(null)}>Cancel import</button>
              </div>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
