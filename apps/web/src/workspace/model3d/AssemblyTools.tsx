import { useState } from 'react';
import { MODEL_DENSITIES, translateAssembly, type ModelScene, type ModelPart } from '@opsis/schema';
import { bounds, subtract, type Solid } from './geometry';

export function AssemblyTools({
  part,
  scene,
  update,
  change,
}: {
  part: ModelPart;
  scene: ModelScene;
  update: (next: ModelPart) => void;
  change: (next: ModelScene) => void;
}) {
  const names = new Set(scene.parts.map((p) => p.assembly).filter(Boolean));
  return (
    <>
      <label>
        Material
        <select
          value={part.material ?? ''}
          onChange={(e) =>
            update({ ...part, material: (e.target.value as ModelPart['material']) || undefined })
          }
        >
          <option value="" disabled={!!part.joint?.responsive || !!part.elasticity}>
            Unspecified
          </option>
          {Object.entries(MODEL_DENSITIES).map(([name, density]) => (
            <option key={name} value={name}>
              {name} · {density} kg/m³
            </option>
          ))}
        </select>
      </label>
      <label>
        Assembly
        <input
          key={part.assembly ?? ''}
          maxLength={48}
          list="assembly-names"
          placeholder="Enter a shared name"
          defaultValue={part.assembly}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const assembly = e.currentTarget.value.trim() || undefined;
            if (assembly !== part.assembly) update({ ...part, assembly });
          }}
        />
      </label>
      <datalist id="assembly-names">
        {[...names].map((name) => (
          <option value={name} key={name} />
        ))}
      </datalist>
      {part.assembly && (
        <form
          className="model-vector"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (part.assembly)
              change(
                translateAssembly(scene, part.assembly, [
                  Number(data.get('X')),
                  Number(data.get('Y')),
                  Number(data.get('Z')),
                ]),
              );
          }}
        >
          <strong>Move {part.assembly} · mm</strong>
          {['X', 'Y', 'Z'].map((axis) => (
            <label key={axis}>
              Δ{axis}
              <input type="number" required name={axis} step="any" defaultValue="0" />
            </label>
          ))}
          <button>Move assembly</button>
        </form>
      )}
    </>
  );
}

export function Measurements({ part, solids }: { part: ModelPart | undefined; solids: Solid[] }) {
  const [reference, setReference] = useState('');
  const other = solids.find((s) => s.part.id === reference && s.part !== part)?.part;
  const extent = bounds(solids)
    .size.map((x) => +x.toFixed(3))
    .join(' × ');
  return (
    <section className="model-measures">
      <strong>Overall · XYZ</strong> {extent} mm
      {part && solids.length > 1 && (
        <>
          <label>
            Measure from {part.name}
            <select value={other?.id ?? ''} onChange={(e) => setReference(e.target.value)}>
              <option value="">Choose second center…</option>
              {solids
                .filter((s) => s.part.id !== part.id)
                .map((s) => (
                  <option key={s.part.id} value={s.part.id}>
                    {s.part.name}
                  </option>
                ))}
            </select>
          </label>
          {other && (
            <output>
              Center distance · {+Math.hypot(...subtract(part.position, other.position)).toFixed(3)}{' '}
              mm
            </output>
          )}
        </>
      )}
    </section>
  );
}
