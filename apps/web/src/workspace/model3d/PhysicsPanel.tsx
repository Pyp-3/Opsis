import { useMemo } from 'react';
import { EARTH_GRAVITY, type ModelScene } from '@opsis/schema';
import { contactLoad, unresolved } from './impacts';
import { deformationAt } from './elasticity';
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
  if (unresolved(solid, seconds))
    return (
      <strong>
        Motion paused at the solver limit. Shorten the cycle or simplify the contacts.
      </strong>
    );
  const r = loadAt(solid, seconds, gravity);
  const transferred = contactLoad(solid, seconds);
  const beam = deformationAt(solid, gravity, transferred);
  return (
    <div className="model-readings">
      <strong>{solid.part.name}</strong>
      {solid.impact && <span>Contact load [{transferred.map(fmt).join(', ')}] N</span>}
      {beam &&
        (beam.valid ? (
          <>
            <span>Tip [{beam.displacement.map(fmt).join(', ')}] mm</span>
            <span>Peak stress {fmt(beam.stress)} MPa</span>
            <span>Axial strain {fmt(beam.strain)}</span>
          </>
        ) : (
          <strong>Small-deflection range exceeded. Showing the unloaded shape.</strong>
        ))}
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
  scene,
  scale,
  setScale,
  seconds,
  duration,
  analysis,
  jump,
}: {
  solids: Solid[];
  selected: string | null;
  scene: ModelScene;
  scale: number;
  setScale: (scale: number) => void;
  seconds: number;
  duration: number;
  analysis: ReturnType<typeof useContacts>;
  jump: (time: number) => void;
}) {
  const { gravity = EARTH_GRAVITY, restitution } = scene;
  const { failed, contacts, scanning, scan, start } = analysis;
  const active =
    solids.find((s) => s.part.id === selected) ??
    solids.find((s) => s.part.joint?.responsive) ??
    solids.find((s) => s.part.load || s.part.joint || s.part.elasticity) ??
    solids[0];
  const names = new Map(solids.map((s) => [s.part.id, s.part.name]));
  const events = useMemo(() => {
    const impacts = active?.impact?.events ?? [];
    const groups: { seconds: number; impulses: typeof impacts }[] = [];
    for (const event of impacts) {
      const last = groups.at(-1);
      if (last?.seconds === event.seconds) last.impulses.push(event);
      else groups.push({ seconds: event.seconds, impulses: [event] });
    }
    return groups;
  }, [active]);
  const current = events.reduce((index, event, i) => (event.seconds <= seconds ? i : index), 0);
  const hit = events[current];
  const pair = ({ a, b }: { a: string; b: string }) => names.get(a) + ' / ' + names.get(b);
  return (
    <section className="model-physics" aria-label="Physics results">
      {active && <Reactions solid={active} seconds={seconds} gravity={gravity} />}
      {hit && (
        <div className="model-row">
          <button onClick={() => jump(hit.seconds)}>
            Impact {current + 1} of {events.length} · {fmt(hit.seconds)} s
          </button>
          {hit.impulses.map((event) => (
            <span key={event.other}>
              {event.other ? names.get(event.other) : 'Travel stop'} · Impulse {fmt(event.impulse)}{' '}
              N·s
            </span>
          ))}
          {events.length > 1 && (
            <>
              <button disabled={current === 0} onClick={() => jump(events[current - 1]!.seconds)}>
                Previous impact
              </button>
              <button
                disabled={current + 1 === events.length}
                onClick={() => jump(events[current + 1]!.seconds)}
              >
                Next impact
              </button>
            </>
          )}
        </div>
      )}
      {solids.some((s) => s.part.elasticity) && (
        <div className="model-row">
          <label>
            Deformation view
            <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
              <option value="0">Rest shape</option>
              <option value="1">Actual size</option>
              {[10, 100, 1000].map((n) => (
                <option key={n} value={n}>
                  Up to {n}×
                </option>
              ))}
            </select>
          </label>
          <small>Free-end loads · magnification affects the preview only.</small>
        </div>
      )}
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
        Assembled · gravity {gravity} m/s² down · XYZ reactions.{' '}
        {restitution !== undefined
          ? 'Restitution ' + restitution + ' · signed rail impulses and sustained contact loads.'
          : solids.length > 1
            ? 'Detection only. Contacts do not change motion.'
            : ''}
      </small>
    </section>
  );
}
