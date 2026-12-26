import { useState } from 'react';
import { ProfileSchema, resolvedSize, type ModelPart } from '@opsis/schema';

export function SolidTools({
  part,
  parts,
  update,
}: {
  part: ModelPart;
  parts: ModelPart[];
  update: (part: ModelPart) => void;
}) {
  const [error, setError] = useState('');
  const drivers = parts.filter((p) => p.id !== part.id && !p.link);
  const usedBy = parts.find((p) => p.operation?.tool === part.id);
  const cutters = parts.filter(
    (p) =>
      p.id !== part.id &&
      !part.mesh &&
      !p.mesh &&
      !p.operation &&
      !p.joint &&
      !p.load &&
      !p.elasticity &&
      !parts.some((base) => base.id !== part.id && base.operation?.tool === p.id),
  );
  return (
    <>
      {part.profile && (
        <form
          className="model-stack"
          onSubmit={(e) => {
            e.preventDefault();
            const raw = String(new FormData(e.currentTarget).get('corners'));
            const profile = ProfileSchema.safeParse(
              raw
                .trim()
                .split(/\s+/)
                .map((pair) => pair.split(',').map((x) => (x ? Number(x) : NaN))),
            );
            if (!profile.success) {
              setError('Enter 3–32 convex corners in counterclockwise order as X,Y pairs.');
              return;
            }
            update({ ...part, profile: profile.data });
            setError('');
          }}
        >
          <label>
            XY profile · scaled to dimensions
            <textarea
              key={JSON.stringify(part.profile)}
              name="corners"
              maxLength={1024}
              defaultValue={part.profile.map((pair) => pair.join(',')).join(' ')}
            />
          </label>
          {error && <span role="alert">{error}</span>}
          <button>Apply profile</button>
        </form>
      )}
      {usedBy && <strong>Tool for {usedBy.name} · hidden in result</strong>}
      {!usedBy && cutters.length > 0 && (
        <details open={!!part.operation}>
          <summary>Solid operation</summary>
          <form
            className="model-stack"
            key={JSON.stringify(part.operation)}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              update({
                ...part,
                operation: {
                  kind: data.get('kind') === 'subtract' ? 'subtract' : 'intersect',
                  tool: String(data.get('tool')),
                },
              });
            }}
          >
            <label>
              Operation
              <select name="kind" defaultValue={part.operation?.kind}>
                <option value="subtract">Subtract</option>
                <option value="intersect">Intersect</option>
              </select>
            </label>
            <label>
              Tool part
              <select name="tool" defaultValue={part.operation?.tool}>
                {cutters.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <button>Apply operation</button>
            {part.operation && (
              <button type="button" onClick={() => update({ ...part, operation: undefined })}>
                Release tool
              </button>
            )}
          </form>
        </details>
      )}
      {!!drivers.length && !parts.some((p) => p.link?.source === part.id) && (
        <details open={!!part.link}>
          <summary>Linked dimension</summary>
          <form
            className="model-stack"
            key={JSON.stringify(part.link)}
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const axis = data.get('axis');
              update({
                ...part,
                size: resolvedSize(part, parts),
                link: {
                  source: String(data.get('source')),
                  axis: axis === 'X' || axis === 'Y' ? axis : 'Z',
                  ratio: Number(data.get('ratio')),
                },
              });
            }}
          >
            <label>
              Match axis
              <select name="axis" defaultValue={part.link?.axis}>
                {['X', 'Y', 'Z'].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <label>
              Source part
              <select name="source" defaultValue={part.link?.source}>
                {drivers.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Scale factor
              <input
                name="ratio"
                type="number"
                required
                step="any"
                min="0.001"
                max="1000"
                defaultValue={part.link?.ratio ?? 1}
              />
            </label>
            <button>Link dimension</button>
            {part.link && (
              <button
                type="button"
                onClick={() =>
                  update({ ...part, size: resolvedSize(part, parts), link: undefined })
                }
              >
                Unlink dimension
              </button>
            )}
          </form>
        </details>
      )}
    </>
  );
}
