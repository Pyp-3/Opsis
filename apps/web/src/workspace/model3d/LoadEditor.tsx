import { EARTH_GRAVITY, type ModelPart, type Vector3 } from '@opsis/schema';

export function LoadEditor({
  part,
  gravity,
  save,
}: {
  part: ModelPart;
  gravity: number | undefined;
  save: (part: ModelPart, gravity?: number) => void;
}) {
  const joint = part.joint;
  const driven = joint?.kind === 'slider' || joint?.kind === 'spring';
  return (
    <details>
      <summary>Forces &amp; gravity</summary>
      <form
        className="model-stack"
        key={JSON.stringify([part.load, gravity, joint?.responsive])}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const vector = (key: string): Vector3 => [
            Number(data.get(key + 0)),
            Number(data.get(key + 1)),
            Number(data.get(key + 2)),
          ];
          const force = vector('force');
          const next = { ...part };
          if (force.some((n) => n !== 0)) next.load = { force, offset: vector('offset') };
          else delete next.load;
          if (driven && joint) {
            next.joint = { ...joint };
            if (data.has('respond')) next.joint.responsive = true;
            else delete next.joint.responsive;
          }
          save(next, Number(data.get('gravity')));
        }}
      >
        <label>
          Scene gravity · m/s² down
          <input
            name="gravity"
            type="number"
            step="any"
            required
            min={0}
            max={1000}
            defaultValue={gravity ?? EARTH_GRAVITY}
          />
        </label>
        {(['force', 'offset'] as const).map((key) => (
          <div className="model-vector" key={key}>
            <strong>{key === 'force' ? 'World force · N' : 'Offset from center · mm'}</strong>
            {['X', 'Y', 'Z'].map((axis, i) => {
              const limit = key === 'force' ? 1e6 : 1e5;
              return (
                <label key={axis}>
                  {axis}
                  <input
                    aria-label={(key === 'force' ? 'Force ' : 'Load offset ') + axis}
                    name={key + i}
                    required
                    type="number"
                    min={-limit}
                    max={limit}
                    step="any"
                    defaultValue={part.load?.[key][i] ?? 0}
                  />
                </label>
              );
            })}
          </div>
        ))}
        <small>
          Y points up. The force stays aligned to the world as its application point rotates.
        </small>
        {!part.material && <small>Choose a material to calculate reactions.</small>}
        {driven && (
          <label className="model-load-response">
            <input
              name="respond"
              type="checkbox"
              defaultChecked={joint?.responsive}
              disabled={!part.material}
            />
            Drive by load
          </label>
        )}
        {driven && (
          <small>
            {joint?.kind === 'slider'
              ? 'A free slider starts at rest and stops at its travel limit.'
              : 'The load shifts the spring’s equilibrium.'}
          </small>
        )}
        <button>Apply forces</button>
        {part.load && (
          <button type="button" onClick={() => save({ ...part, load: undefined })}>
            Clear force
          </button>
        )}
      </form>
    </details>
  );
}
