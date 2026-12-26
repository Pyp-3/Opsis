import { EARTH_GRAVITY } from '@opsis/schema';
import type { Solid } from './geometry';
import type { Contacts } from './collision';
import { loadAt } from './loads';
import type { useContacts } from './useContacts';

export function showContacts(solids: Solid[], contacts?: Contacts) {
  if (!contacts?.pairs.length) return solids;
  const colors = new Map<string, string>();
  for (const { a, b, state } of contacts.pairs)
    for (const id of [a, b])
      if (state === 'overlap' || !colors.has(id))
        colors.set(id, state === 'overlap' ? '#f06d54' : '#ffbd42');
  return solids.map((s) => {
    const color = colors.get(s.part.id);
    return color ? { ...s, part: { ...s.part, color } } : s;
  });
}
const fmt = (x: number) => (Math.abs(x) < 1e-10 ? '0' : Number(x.toPrecision(5)).toString());

function Reactions({
  solid,
  seconds,
  gravity,
}: {
  solid: Solid;
  seconds: number;
  gravity: number;
}) {
  const r = loadAt(solid, seconds, gravity);
  return (
    <div className="model-readings">
      <strong>{solid.part.name}</strong>
      {!r ? (
        <span>Choose a material on a solid with volume to calculate reactions.</span>
      ) : (
        <>
          <span>Weight {fmt(-r.weight[1])} N</span>
          {solid.part.load && <span>Applied [{solid.part.load.force.map(fmt).join(', ')}] N</span>}
          <span>Reaction [{r.force.map(fmt).join(', ')}] N</span>
          <span>Moment [{r.moment.map(fmt).join(', ')}] N·m</span>
          {solid.part.joint && (
            <>
              <span>Acceleration [{r.acceleration.map(fmt).join(', ')}] m/s²</span>
              <span>
                {r.turning ? 'Torque' : 'Axial force'} {fmt(r.effort)} {r.turning ? 'N·m' : 'N'}
              </span>
              <span>Power {fmt(r.power)} W</span>
            </>
          )}
        </>
      )}
    </div>
  );
}
export function PhysicsPanel({
  solids,
  selected,
  gravity = EARTH_GRAVITY,
  seconds,
  duration,
  analysis,
  jump,
}: {
  solids: Solid[];
  selected: string | null;
  gravity: number | undefined;
  seconds: number;
  duration: number;
  analysis: ReturnType<typeof useContacts>;
  jump: (time: number) => void;
}) {
  const { failed, contacts, scanning, scan, start } = analysis;
  const active =
    solids.find((s) => s.part.id === selected) ??
    solids.find((s) => s.part.load || s.part.joint) ??
    solids[0];
  const names = new Map(solids.map((s) => [s.part.id, s.part.name]));
  const pair = ({ a, b }: { a: string; b: string }) => names.get(a) + ' / ' + names.get(b);
  return (
    <section className="model-physics" aria-label="Physics results">
      {active && <Reactions solid={active} seconds={seconds} gravity={gravity} />}
      {solids.length > 1 && (
        <div className="model-row">
          {failed ? (
            <strong>Contact check failed. Reopen Physics to retry.</strong>
          ) : (
            <>
              {duration > 0 && (
                <button
                  disabled={scanning}
                  onClick={() => {
                    jump(seconds);
                    start(duration);
                  }}
                >
                  {scanning ? 'Scanning…' : 'Scan motion'}
                </button>
              )}
              {!contacts ? (
                <span>Checking pose…</span>
              ) : (
                <>
                  {contacts.incomplete ? (
                    <strong>Partial pose check</strong>
                  ) : (
                    !contacts.pairs.length && <span>No contact at this pose</span>
                  )}
                  {contacts.pairs.map((hit) => (
                    <strong key={JSON.stringify([hit.a, hit.b])}>
                      {hit.state === 'overlap' ? 'Overlap' : 'Touching'} · {pair(hit)}
                    </strong>
                  ))}
                </>
              )}
              {scan && (
                <>
                  {scan.incomplete ? (
                    <strong>Partial scan · some intervals or pairs unresolved</strong>
                  ) : (
                    !scan.pairs.length && <strong>No contact over {fmt(duration)} s</strong>
                  )}
                  {scan.pairs.map((hit) => (
                    <button key={JSON.stringify([hit.a, hit.b])} onClick={() => jump(hit.seconds)}>
                      {hit.seconds === 0 && hit.state === 'overlap'
                        ? 'Initial overlap'
                        : 'First contact'}{' '}
                      · {fmt(hit.seconds)} s · {pair(hit)}
                    </button>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      )}
      <small>
        Assembled · gravity {gravity} m/s² down · XYZ reactions at each support. Contacts do not
        transfer forces or stop motion.
      </small>
    </section>
  );
}
