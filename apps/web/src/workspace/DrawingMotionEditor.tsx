import { useState, type FormEvent } from 'react';
import {
  DrawingMotionSchema,
  drawingPose,
  type DrawingKeyframe,
  type DrawingMotion,
} from '@opsis/schema';

const fields = [
  ['x', 'Offset X', -100_000, 100_000],
  ['y', 'Offset Y', -100_000, 100_000],
  ['rotation', 'Turn (°)', -36_000, 36_000],
  ['scale', 'Scale', 0.01, 20],
  ['opacity', 'Opacity', 0, 1],
] as const;

type EditorProps = {
  motion: DrawingMotion | undefined;
  onChange: ((next: DrawingMotion | undefined) => void) | null;
};

export function DrawingMotionEditor({ motion, onChange }: EditorProps) {
  const [selected, select] = useState<number | 'new' | null>(null);
  const frames = motion?.keyframes ?? [];
  const canAdd = onChange && frames.length < 32;
  const frame =
    selected === 'new' && canAdd
      ? undefined
      : (frames.find(({ time }) => time === selected) ?? frames[0]);

  return (
    <details className="drawing-motion">
      <summary>
        Animation
        {motion && (
          <small>
            {frames.length} {frames.length === 1 ? 'keyframe' : 'keyframes'}
          </small>
        )}
      </summary>
      {motion && (
        <select
          aria-label="Animation keyframe"
          value={frame?.time ?? 'new'}
          onChange={({ target }) => select(target.value === 'new' ? 'new' : Number(target.value))}
        >
          {frames.map(({ time }, index) => (
            <option key={time} value={time}>
              Keyframe {index + 1} · {time} s
            </option>
          ))}
          {canAdd && <option value="new">+ New keyframe</option>}
        </select>
      )}
      {/* Undo and remote edits replace the draft, even when the selected time is unchanged. */}
      <KeyframeForm
        key={JSON.stringify([motion, frame?.time])}
        motion={motion}
        frame={frame}
        onChange={onChange}
        select={select}
      />
    </details>
  );
}

function KeyframeForm({
  motion,
  frame,
  onChange,
  select,
}: EditorProps & { frame: DrawingKeyframe | undefined; select: (time: number | null) => void }) {
  const frames = motion?.keyframes ?? [];
  const duration = frames.at(-1)?.time ?? 0;
  const [time, setTime] = useState(
    String(frame?.time ?? (duration < 120 ? Math.min(120, duration + 1) : '')),
  );
  const [error, setError] = useState('');
  const others = frames.filter((item) => item !== frame);
  const previous = others.filter((item) => item.time < Number(time));
  const inherited = drawingPose({ keyframes: previous }, Number(time));

  function save(next: DrawingMotion, selectedTime: number | null) {
    const result = DrawingMotionSchema.safeParse(next);
    if (!result.success) {
      setError(result.error.issues[0]?.message ?? 'Check the keyframe values.');
      return;
    }
    setError('');
    select(selectedTime);
    onChange?.(result.data);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onChange) return;
    const data = new FormData(event.currentTarget);
    const next: DrawingKeyframe = { time: Number(time) };
    // Leave empty fields sparse so later edits to earlier frames still propagate.
    for (const [key] of fields) {
      const value = data.get(key);
      if (value) next[key] = Number(value);
    }
    const easing = data.get('easing');
    if (easing === 'hold' || easing === 'smooth') next.easing = easing;
    else if (frame?.easing === 'linear') next.easing = 'linear';
    const updated: DrawingMotion = { keyframes: [...others, next].sort((a, b) => a.time - b.time) };
    const x = data.get('pivotX');
    const y = data.get('pivotY');
    if (x || y) updated.pivot = [Number(x), Number(y)];
    save(updated, next.time);
  }

  return (
    <form onSubmit={submit} onChange={() => setError('')}>
      <fieldset className="drawing-fieldset" disabled={!onChange}>
        <div className="drawing-options">
          <label>
            Time (s)
            <input
              type="number"
              min={0}
              max={120}
              step="any"
              required
              value={time}
              onChange={({ target }) => setTime(target.value)}
            />
          </label>
          <label>
            Easing
            <select name="easing" defaultValue={frame?.easing ?? 'linear'}>
              <option value="linear">Linear</option>
              <option value="smooth">Smooth</option>
              <option value="hold">Hold</option>
            </select>
          </label>
          {fields.map(([key, label, min, max]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                name={key}
                min={min}
                max={max}
                step="any"
                aria-label={key === 'opacity' ? 'Animation opacity' : label}
                defaultValue={frame?.[key] ?? ''}
                placeholder={String(inherited[key])}
              />
            </label>
          ))}
        </div>
        <p className="drawing-hint">
          Blank values carry forward. Easing sets how you reach this keyframe.
        </p>
        <details>
          <summary>Pivot offset</summary>
          <p className="drawing-hint">From the drawing centre, for all keyframes.</p>
          <div className="drawing-options">
            {['X', 'Y'].map((axis, index) => (
              <label key={axis}>
                Pivot {axis}
                <input
                  type="number"
                  name={`pivot${axis}`}
                  min={-100000}
                  max={100000}
                  step="any"
                  defaultValue={motion?.pivot?.[index] ?? ''}
                  placeholder="0"
                />
              </label>
            ))}
          </div>
        </details>
        {error && (
          <p role="alert" className="drawing-hint">
            {error}
          </p>
        )}
        {onChange && (
          <>
            <button type="submit" className="drawing-delete">
              {frame ? 'Update keyframe' : 'Add keyframe'}
            </button>
            {frame && motion && others.length > 0 && (
              <button
                type="button"
                className="drawing-link"
                onClick={() => save({ ...motion, keyframes: others }, null)}
              >
                Delete keyframe
              </button>
            )}
            {motion && (
              <button
                type="button"
                className="drawing-link"
                onClick={() => {
                  select(null);
                  onChange(undefined);
                }}
              >
                Remove animation
              </button>
            )}
          </>
        )}
      </fieldset>
    </form>
  );
}
