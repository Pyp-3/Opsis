import { useState, useEffect, useMemo } from 'react';
import { simulationDuration, type ModelScene, type ModelPart } from '@opsis/schema';
import { readingAt, motionBounds, type Joint } from './motion';
import { ModelViewport } from './ModelViewport';
import { useContacts } from './useContacts';
import { PhysicsPanel, showContacts } from './PhysicsPanel';
import { explode, type Solid } from './geometry';

export function JointEditor({
  part,
  update,
}: {
  part: ModelPart;
  update: (part: ModelPart) => void;
}) {
  const j = part.joint;
  const [kind, choose] = useState<Joint['kind']>(j?.kind ?? 'hinge');
  const turning = kind === 'hinge' || kind === 'motor';
  return (
    <details open={!!j}>
      <summary>Motion joint</summary>
      <form
        className="model-stack"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const axis = data.get('axis');
          const value = (key: string) => Number(data.get(key));
          update({
            ...part,
            joint: {
              ...(j?.responsive && !turning && { responsive: true }),
              kind,
              axis: axis === 'X' || axis === 'Y' ? axis : 'Z',
              pivot: [value('X'), value('Y'), value('Z')],
              travel: value('travel'),
              period: value('period'),
            },
          });
        }}
      >
        <label>
          Joint type
          <select value={kind} onChange={(e) => choose(e.target.value as Joint['kind'])}>
            <option value="hinge">Hinge</option>
            <option value="slider">Slider</option>
            <option value="motor">Rotary motor</option>
            <option value="spring">Damped spring</option>
          </select>
        </label>
        <label>
          World axis
          <select name="axis" defaultValue={j?.axis ?? 'Z'}>
            {['X', 'Y', 'Z'].map((axis) => (
              <option key={axis}>{axis}</option>
            ))}
          </select>
        </label>
        {turning && (
          <div className="model-vector">
            <strong>Pivot offset · mm</strong>
            {['X', 'Y', 'Z'].map((axis, i) => (
              <label key={axis}>
                {axis}
                <input
                  name={axis}
                  type="number"
                  step="any"
                  required
                  min={-100000}
                  max={100000}
                  defaultValue={j?.pivot[i] ?? 0}
                />
              </label>
            ))}
          </div>
        )}
        {kind !== 'motor' && (
          <label>
            Travel · {turning ? 'degrees' : 'mm'}
            <input
              type="number"
              name="travel"
              step="any"
              required
              min={-100000}
              max={100000}
              defaultValue={j?.travel ?? 90}
            />
          </label>
        )}
        <label>
          {kind === 'spring' ? 'Natural period' : 'Cycle'} · seconds
          <input
            name="period"
            type="number"
            step="any"
            required
            min={0.2}
            max={60}
            defaultValue={j?.period ?? 2}
          />
        </label>
        <button>Set joint</button>
        {j && (
          <button type="button" onClick={() => update({ ...part, joint: undefined })}>
            Remove joint
          </button>
        )}
      </form>
    </details>
  );
}

export function Mechanism({
  initialTime = 0,
  analyze = false,
  separation = 0,
  scene,
  onWireframe,
  solids,
  selected,
  select,
}: {
  analyze?: boolean | undefined;
  separation?: number | undefined;
  initialTime?: number | undefined;
  scene: ModelScene;
  onWireframe?: ((enabled: boolean) => void) | undefined;
  solids: Solid[];
  selected: string | null;
  select: (id: string | null) => void;
}) {
  const [playing, play] = useState(false);
  const [seconds, seek] = useState(initialTime);
  const movers = solids.filter((s) => s.part.joint);
  const moving = movers.find((s) => s.part.id === selected) ?? movers[0];
  const duration = simulationDuration(
    movers.map((s) => s.part),
    scene.town,
  );
  const t = duration ? Math.min(seconds, duration) : 0;
  const [inspect, setInspect] = useState<boolean>();
  const [scale, setScale] = useState(100);
  const active =
    solids.length > 0 &&
    (inspect ??
      (analyze ||
        solids.some((s) => s.part.load || s.part.elasticity || s.part.joint?.responsive)));
  const analysis = useContacts(solids, t, active && solids.length > 1);
  const display = useMemo(() => explode(solids, separation / 100), [solids, separation]);
  const marked = useMemo(
    () => showContacts(display, analysis.contacts),
    [display, analysis.contacts],
  );
  const frame = useMemo(() => motionBounds(display, 'sweep'), [display]);
  useEffect(() => {
    if (!playing || !duration) return;
    let last = performance.now();
    let id: number;
    const tick = (now: number) => {
      const elapsed = now - last;
      if (elapsed >= 1000 / 30) {
        seek((time) => (time + elapsed / 1000) % duration);
        last = now;
      }
      id = requestAnimationFrame(tick);
    };
    const hide = () => {
      if (document.hidden) play(false);
    };
    document.addEventListener('visibilitychange', hide);
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [playing, duration]);
  const joint = moving?.part.joint;
  const reading = moving && readingAt(moving, t);
  const unit = joint?.kind === 'slider' || joint?.kind === 'spring' ? 'mm' : '°';
  return (
    <>
      <ModelViewport
        seconds={t}
        scene={scene}
        deformationScale={active ? scale : 0}
        onWireframe={onWireframe}
        solids={marked}
        selected={selected}
        select={select}
        frame={frame}
      />
      {(duration > 0 || solids.length > 0) && (
        <div className="model-row model-playback">
          {solids.length > 0 && (
            <button aria-pressed={active} onClick={() => setInspect(!active)}>
              Physics
            </button>
          )}
          {duration > 0 && (
            <>
              <button onClick={() => play(!playing)}>
                {playing ? 'Pause motion' : 'Play motion'}
              </button>
              <button
                onClick={() => {
                  play(false);
                  seek(0);
                }}
              >
                Reset motion
              </button>
              <input
                aria-label="Simulation time"
                type="range"
                min={0}
                max={duration}
                step={0.001}
                value={t}
                onChange={(e) => {
                  play(false);
                  seek(e.target.valueAsNumber);
                }}
              />
              <span>
                {t.toFixed(2)} s{' '}
                {moving && reading && (
                  <>
                    · {moving.part.name} · {reading.position.toFixed(1)} {unit} ·{' '}
                    {reading.velocity.toFixed(1)} {unit}/s
                  </>
                )}
              </span>
            </>
          )}
        </div>
      )}
      {active && (
        <PhysicsPanel
          solids={solids}
          selected={selected}
          scene={scene}
          scale={scale}
          setScale={setScale}
          seconds={t}
          duration={movers.length ? duration : 0}
          analysis={analysis}
          jump={(time) => {
            play(false);
            seek(time);
          }}
        />
      )}
    </>
  );
}
