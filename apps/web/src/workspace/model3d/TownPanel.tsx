import { TownSchema, type Town } from '@opsis/schema';

const controls = [
  ['columns', 'Columns'],
  ['rows', 'Rows'],
  ['levels', 'Max floors'],
  ['seed', 'Layout seed'],
  ['vehicles', 'Cars'],
  ['packets', 'Packets / tick'],
  ['capacity', 'Link capacity'],
] as const;

export function TownPanel({
  town,
  edit,
}: {
  town: Town;
  edit: ((next: Town | null) => void) | null;
}) {
  return (
    <form
      className="town-panel"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const draft = { ...town, crossings: data.get('crossings') };
        for (const [name] of controls) draft[name] = Number(data.get(name));
        edit?.(TownSchema.parse(draft));
      }}
    >
      <h2>
        Town <small>{town.columns * town.rows} buildings</small>
      </h2>
      <fieldset disabled={!edit}>
        {controls.map(([name, label]) => {
          const rule = TownSchema.shape[name];
          return (
            <label key={name}>
              {label}
              <input
                type="number"
                required
                name={name}
                defaultValue={town[name]}
                min={rule.minValue ?? undefined}
                max={rule.maxValue ?? undefined}
              />
            </label>
          );
        })}
        <label>
          Crossings
          <select name="crossings" defaultValue={town.crossings}>
            <option value="open">All open</option>
            <option value="bridge">One bridge</option>
            <option value="closed">Closed</option>
          </select>
        </label>
      </fieldset>
      {edit && (
        <div className="model-row">
          <button type="submit" className="primary">
            Update town
          </button>
          <button type="button" onClick={() => edit(null)}>
            Remove town
          </button>
        </div>
      )}
      <p>
        Change the seed for a new skyline. Add cars or packets to simulate 24 seconds. Each link
        carries up to its capacity every ¼ second. Dashed red crossings are closed.
      </p>
      <small>Measurements and exports include individual solids only.</small>
    </form>
  );
}
