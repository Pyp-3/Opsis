import type { ModelPart, ModelScene } from '@opsis/schema';

export function ImpactEditor({
  scene,
  change,
}: {
  scene: ModelScene;
  change: ((scene: ModelScene) => void) | null;
}) {
  const enabled = scene.restitution !== undefined;
  return (
    <details className="model-engineering">
      <summary>Impact response · {enabled ? scene.restitution : 'off'}</summary>
      <form
        key={String(scene.restitution)}
        className="model-stack"
        onSubmit={(event) => {
          event.preventDefault();
          change?.({
            ...scene,
            restitution: Number(new FormData(event.currentTarget).get('bounce')),
          });
        }}
      >
        <label>
          Restitution
          <input
            type="number"
            required
            step="any"
            min={0}
            max={1}
            name="bounce"
            defaultValue={scene.restitution ?? 0.6}
            disabled={!change}
          />
        </label>
        <small>
          0 stops rebound. 1 returns the full approach speed. Use fixed parts and load-driven
          sliders on one axis with unrotated boxes or spheres.
        </small>
        {change && (
          <>
            <button>{enabled ? 'Update impacts' : 'Enable impacts'}</button>
            {enabled && (
              <button
                type="button"
                onClick={() => {
                  const next = { ...scene };
                  delete next.restitution;
                  change(next);
                }}
              >
                Disable impacts
              </button>
            )}
          </>
        )}
      </form>
    </details>
  );
}

export function ElasticityEditor({
  part,
  update,
}: {
  part: ModelPart;
  update: (next: ModelPart) => void;
}) {
  const spec = part.elasticity;
  return (
    <details>
      <summary>Elastic deformation</summary>
      <form
        key={JSON.stringify(spec)}
        className="model-stack"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const axis = data.get('axis');
          update({
            ...part,
            elasticity: {
              axis: axis === 'Y' || axis === 'Z' ? axis : 'X',
              fixed: data.get('fixed') === 'positive' ? 'positive' : 'negative',
              modulus: Number(data.get('modulus')),
            },
          });
        }}
      >
        <label>
          Beam axis
          <select name="axis" defaultValue={spec?.axis ?? 'X'}>
            {['X', 'Y', 'Z'].map((axis) => (
              <option key={axis}>{axis}</option>
            ))}
          </select>
        </label>
        <label>
          Fixed end
          <select name="fixed" defaultValue={spec?.fixed ?? 'negative'}>
            <option value="negative">Negative end</option>
            <option value="positive">Positive end</option>
          </select>
        </label>
        <label>
          Young’s modulus · GPa
          <input
            name="modulus"
            type="number"
            step="any"
            min={0.000001}
            max={10000}
            required
            defaultValue={spec?.modulus}
            placeholder="Enter material stiffness"
          />
        </label>
        <small>
          The estimate places applied and transferred forces at the free end, ignoring offsets.
          Choose a material for self-weight.
        </small>
        <button disabled={!part.material}>Apply elasticity</button>
        {spec && (
          <button type="button" onClick={() => update({ ...part, elasticity: undefined })}>
            Remove elasticity
          </button>
        )}
      </form>
    </details>
  );
}
