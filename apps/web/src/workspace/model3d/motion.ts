import { impactMotion } from './impacts';
import { radians, rotate, type ModelPart, type Vector3 } from '@opsis/schema';
import { add, bounds, mapFaces, subtract, type Solid } from './geometry';

export type Joint = NonNullable<ModelPart['joint']>;

/** Analytic positions and velocities make scrubbing and play agree at every frame.
 * The spring is a unit step with a fixed damping ratio of 0.2, from rest. */
export function displacement(joint: Joint, seconds: number) {
  const { period, travel, kind } = joint;
  const omega = (2 * Math.PI) / period,
    phase = omega * seconds;
  if (kind === 'motor')
    return {
      position: (360 * (seconds % period)) / period,
      velocity: 360 / period,
      acceleration: 0,
    };
  if (kind === 'spring') {
    const damping = 0.2,
      b = Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-damping * phase);
    return {
      position: travel * (1 - decay * (Math.cos(b * phase) + (damping / b) * Math.sin(b * phase))),
      velocity: (travel * omega * decay * Math.sin(b * phase)) / b,
      acceleration:
        travel * omega ** 2 * decay * (Math.cos(b * phase) - (damping * Math.sin(b * phase)) / b),
    };
  }
  return {
    position: (travel * (1 - Math.cos(phase))) / 2,
    velocity: (travel * omega * Math.sin(phase)) / 2,
    acceleration: (travel * omega ** 2 * Math.cos(phase)) / 2,
  };
}

// Incoming acceleration is in mm/s². A spring's unloaded equilibrium
// shifts by F/k, with k=mω². A free slider starts at rest and has rigid stops.
function stroke(solid: Solid, joint: Joint) {
  const a = solid.axialAcceleration;
  if (a === undefined) return joint.travel;
  if (joint.kind === 'spring') return joint.travel + a * (joint.period / (2 * Math.PI)) ** 2;
  return Math.sign(a) * Math.abs(joint.travel);
}

export function readingAt(solid: Solid, seconds: number) {
  const j = solid.part.joint;
  if (!j) return;
  if (solid.impact) return impactMotion(solid.impact, seconds);
  const a = solid.axialAcceleration;
  if (a === undefined) return displacement(j, seconds);
  const travel = stroke(solid, j);
  if (j.kind === 'spring') return displacement({ ...j, travel }, seconds);
  const position = (a * seconds ** 2) / 2;
  return Math.abs(position) >= Math.abs(travel)
    ? { position: travel, velocity: 0, acceleration: 0 }
    : { position, velocity: a * seconds, acceleration: a };
}

export function pose(solids: Solid[], seconds: number): Solid[] {
  if (!solids.some((s) => s.part.joint)) return solids;
  return solids.map((solid) => {
    const { part, faces } = solid;
    if (!part.joint || seconds === 0) return solid;
    const joint = part.joint;
    const delta: Vector3 = [0, 0, 0];
    delta['XYZ'.indexOf(joint.axis)] = readingAt(solid, seconds)!.position;
    const pivot = add(part.position, joint.pivot);
    const transform = (v: Vector3) =>
      joint.kind === 'slider' || joint.kind === 'spring'
        ? add(v, delta)
        : add(pivot, rotate(subtract(v, pivot), delta));
    return {
      ...solid,
      ...(solid.round && { round: { ...solid.round, center: transform(solid.round.center) } }),
      faces: mapFaces(faces, transform),
    };
  });
}

/** The displayed hinge sweeps only part of a circle. In the plane of rotation,
 * extrema occur at the two ends or a multiple of a quarter turn in between. */
function hingeSweep(solid: Solid, pivot: Vector3, axis: 0 | 1 | 2, travel: number): Solid {
  const [u, v] = (
    [
      [1, 2],
      [2, 0],
      [0, 1],
    ] as const
  )[axis];
  const low: Vector3 = [Infinity, Infinity, Infinity],
    high: Vector3 = [-Infinity, -Infinity, -Infinity];
  const span = radians(travel);
  const quarter = Math.PI / 2;
  for (const face of solid.faces)
    for (const point of face) {
      const offset = subtract(point, pivot);
      const radius = Math.hypot(offset[u], offset[v]);
      const start = Math.atan2(offset[v], offset[u]);
      const from = start + Math.min(0, span),
        to = start + Math.max(0, span);
      const include = (angle: number) => {
        const x = pivot[u] + radius * Math.cos(angle),
          y = pivot[v] + radius * Math.sin(angle);
        low[u] = Math.min(low[u], x);
        low[v] = Math.min(low[v], y);
        high[u] = Math.max(high[u], x);
        high[v] = Math.max(high[v], y);
      };
      include(from);
      include(to);
      for (let k = Math.ceil(from / quarter); k * quarter <= to; k++) include(k * quarter);
      low[axis] = Math.min(low[axis], point[axis]);
      high[axis] = Math.max(high[axis], point[axis]);
    }
  return { part: solid.part, faces: [[low, high, low]] };
}

/** Frame the entire stroke so the camera never follows the moving part. */
export function motionBounds(solids: Solid[], framing: 'orbit' | 'sweep' = 'orbit') {
  const envelope = solids.map((solid): Solid => {
    const { part, faces } = solid;
    const j = part.joint;
    if (!j || !faces.length) return { part, faces };
    if (solid.impact) {
      const { axis, low, high } = solid.impact;
      const shifted = (value: number) =>
        mapFaces(faces, (point) => {
          const p: Vector3 = [...point];
          p[axis] = p[axis]! + value;
          return p;
        });
      return { part, faces: [...shifted(low), ...shifted(high)] };
    }
    if (j.kind === 'slider' || j.kind === 'spring') {
      const shift: Vector3 = [0, 0, 0];
      shift['XYZ'.indexOf(j.axis)] = stroke(solid, j) * (j.kind === 'spring' ? 1.53 : 1);
      return { part, faces: [...faces, ...mapFaces(faces, (v) => add(v, shift))] };
    }
    const pivot = add(part.position, j.pivot);
    const i = ({ X: 0, Y: 1, Z: 2 } as const)[j.axis];
    if (framing === 'sweep' && j.kind === 'hinge' && Math.abs(j.travel) < 360)
      return hingeSweep({ part, faces }, pivot, i, j.travel);
    // The rotation axis is a line. A distant point on it must not stretch the frame.
    pivot[i] = faces[0]![0][i];
    let r = 0;
    for (const face of faces)
      for (const v of face) {
        const offset = subtract(v, pivot);
        offset[i] = 0;
        r = Math.max(r, Math.hypot(...offset));
      }
    const radius: Vector3 = [r, r, r];
    radius[i] = 0;
    return { part, faces: [...faces, [subtract(pivot, radius), pivot, add(pivot, radius)]] };
  });
  return bounds(envelope);
}

/** Maximum distance any surface point can travel from the interval midpoint.
 * Used to discard whole time intervals, including between rendered frames. */
export function motionMargin(solid: Solid, start: number, end: number) {
  const joint = solid.part.joint;
  if (!joint) return 0;
  const half = (end - start) / 2;
  if (solid.impact) return half * solid.impact.maxSpeed;
  const omega = (2 * Math.PI) / joint.period;
  const travel = Math.abs(stroke(solid, joint));
  if (joint.kind === 'slider') {
    if (solid.axialAcceleration !== undefined) {
      const at = (t: number) => readingAt(solid, t)!.position;
      const mid = at(start + half);
      return Math.max(Math.abs(at(start) - mid), Math.abs(at(end) - mid));
    }
    return Math.min(travel, (half * travel * omega) / 2);
  }
  if (joint.kind === 'spring') return (half * travel * omega) / Math.sqrt(1 - 0.2 ** 2);
  const pivot = add(solid.part.position, joint.pivot);
  let radius = 0;
  for (const face of solid.faces)
    for (const point of face) {
      const arm = subtract(point, pivot);
      arm['XYZ'.indexOf(joint.axis)] = 0;
      radius = Math.max(radius, Math.hypot(...arm));
    }
  const rate = joint.kind === 'motor' ? omega : (omega * radians(travel)) / 2;
  return radius * Math.min(2, half * rate);
}
