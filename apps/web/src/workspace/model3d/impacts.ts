import { impactConstraints, type Vector3 } from '@opsis/schema';
import { properties } from './engineering';
import type { Solid } from './geometry';

type Motion = { position: number; velocity: number; acceleration: number };
type Segment = Motion & { seconds: number; transfer: number };
type Impact = { seconds: number; other: string | null; impulse: number };
export type ImpactTrack = {
  axis: number;
  segments: Segment[];
  events: Impact[];
  low: number;
  high: number;
  maxSpeed: number;
  incompleteFrom?: number;
};

// Each gap is upper minus lower position along the rail, plus its rest value.
// A fixed stop has zero inverse mass, just like an immovable body.
type Body = Motion & { inverse: number; free: number; track: ImpactTrack };
type Contact = {
  lower: Body;
  upper: Body;
  rest: number;
  stop: boolean;
  target: number;
  impulse: number;
  force: number;
};
const gap = (c: Contact) => c.rest + c.upper.position - c.lower.position;
const speed = (c: Contact) => c.upper.velocity - c.lower.velocity;
const distanceTolerance = 1e-8; // mm
const tolerance = 1e-9;
const settleSpeed = 1; // mm/s
const justAfter = (a: number, b: number) => a > b && a - b <= Number.EPSILON * 8 * Math.abs(b);
const travel = (s: Motion, t: number) => s.position + t * (s.velocity + 0.5 * s.acceleration * t);

function track(axis: number): ImpactTrack {
  return { axis, segments: [], events: [], low: 0, high: 0, maxSpeed: 0 };
}
function body(axis: number, inverse = 0, free = 0): Body {
  return { position: 0, velocity: 0, acceleration: 0, free, inverse, track: track(axis) };
}
function contact(lower: Body, upper: Body, rest: number, stop = false): Contact {
  return { lower, upper, rest, stop, target: 0, impulse: 0, force: 0 };
}

// Solve relative speed after impact, then non-penetrating accelerations
// for the remaining resting contacts. Accumulated impulses are unilateral:
// supports can push but never pull. The second solve supplies continuous
// forces, so N·s are never converted to N using a display frame interval.
function project(
  contacts: Contact[],
  quantity: 'velocity' | 'acceleration',
  budget: { remaining: number },
) {
  const field = quantity === 'velocity' ? 'impulse' : 'force';
  // A tall stack needs more passes than isolated pairs. Limit total
  // constraint visits across all solves, including subsequent impacts.
  for (let iteration = 0; iteration < 4096; iteration++) {
    budget.remaining -= contacts.length;
    if (budget.remaining < 0) return false;
    let residual = 0;
    for (const c of contacts) {
      const { lower, upper } = c;
      const target = quantity === 'velocity' ? c.target : 0;
      const inverse = lower.inverse + upper.inverse;
      const next = Math.max(0, c[field] + (target + lower[quantity] - upper[quantity]) / inverse);
      const change = next - c[field];
      c[field] = next;
      lower[quantity] -= change * lower.inverse;
      upper[quantity] += change * upper.inverse;
      residual = Math.max(residual, Math.abs(change) * inverse);
    }
    if (residual < tolerance) return true;
  }
  return false;
}

// Parallel fixed supports on the same side of a slider impose an
// identical constraint. With no rotational freedom or contact stiffness
// the individual reactions are indeterminate. Assign equal shares so
// the parts list order cannot determine which support gets the load.
function shareSupportLoads(touching: Contact[]) {
  for (const side of ['lower', 'upper'] as const) {
    const groups = new Map<Body, Contact[]>();
    for (const c of touching) {
      if (c.stop || c[side].inverse === 0 || c[side === 'lower' ? 'upper' : 'lower'].inverse !== 0)
        continue;
      const group = groups.get(c[side]) ?? [];
      group.push(c);
      groups.set(c[side], group);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (const key of ['force', 'impulse'] as const) {
        const share = group.reduce((total, c) => total + c[key], 0) / group.length;
        for (const c of group) c[key] = share;
      }
    }
  }
}

// Smallest closing root of g + v*t + a*t²/2 = 0. Rationalizing
// the root when v < 0 avoids cancellation on fast thin crossings.
function arrival(c: Contact) {
  const g = Math.max(0, gap(c)),
    v = speed(c),
    a = c.upper.acceleration - c.lower.acceleration;
  if (g <= distanceTolerance && v <= tolerance * 8) return Infinity;
  if (v >= 0 && a >= 0) return Infinity;
  const d = v * v - 2 * a * g;
  if (d <= 0) return Infinity;
  return v < 0 ? (2 * g) / (Math.sqrt(d) - v) : -(v + Math.sqrt(d)) / a;
}
function advance(s: Body, dt: number) {
  const { track } = s;
  if (s.acceleration) {
    const peak = -s.velocity / s.acceleration;
    if (peak > 0 && peak < dt) {
      const position = travel(s, peak);
      track.low = Math.min(track.low, position);
      track.high = Math.max(track.high, position);
    }
  }
  s.position = travel(s, dt);
  s.velocity += dt * s.acceleration;
  track.low = Math.min(track.low, s.position);
  track.high = Math.max(track.high, s.position);
  track.maxSpeed = Math.max(track.maxSpeed, Math.abs(s.velocity));
}

/** Build a bounded, serializable trajectory once. Rendering, worker scans,
 * seeking and Play the process then sample identical intervals. */
export function withImpacts(solids: Solid[], restitution: number, duration: number) {
  const layout = impactConstraints(solids.map((s) => s.part));
  if ('error' in layout) throw new Error(layout.error);
  const { axis } = layout;
  const bodies = solids.map((s) =>
    body(axis, s.part.joint ? 1 / properties(s).mass! : 0, s.axialAcceleration),
  );
  const ids = new Map(bodies.map((s, i) => [s, solids[i]!.part.id]));
  const contacts = layout.gaps.map(({ lower, upper, separation }) => {
    const rest =
      solids[upper]!.part.position[axis]! - solids[lower]!.part.position[axis]! - separation;
    return contact(bodies[lower]!, bodies[upper]!, rest);
  });
  const wall = body(axis);
  for (const [i, s] of solids.entries()) {
    if (!s.part.joint) continue;
    const limit = Math.abs(s.part.joint.travel);
    const slider = bodies[i]!;
    contacts.push(contact(wall, slider, limit, true), contact(slider, wall, limit, true));
  }
  let seconds = 0;
  const budget = { remaining: 500000 };
  for (let step = 0; ; step++) {
    const touching = contacts.filter((c) => gap(c) <= distanceTolerance);
    for (const c of touching) {
      // Snap rail endpoints to their configured travel after solving a
      // quadratic flight, which can round a few ulps past the stop.
      if (c.lower === wall) c.upper.position = -c.rest;
      if (c.upper === wall) c.lower.position = c.rest;
      c.force = c.impulse = 0;
      c.target = !c.stop && speed(c) < -settleSpeed ? -speed(c) * restitution : 0;
    }
    for (const s of bodies) s.acceleration = s.free;
    const solved =
      step < 512 &&
      project(touching, 'velocity', budget) &&
      project(
        touching.filter((c) => speed(c) <= 8 * tolerance),
        'acceleration',
        budget,
      );
    if (!solved) {
      // A long ricochet train or an ill-conditioned stack must never
      // silently continue through an obstacle when the work limit is hit.
      for (const s of bodies) {
        s.track.incompleteFrom = seconds;
        s.track.segments.push({
          seconds,
          position: s.position,
          velocity: 0,
          acceleration: 0,
          transfer: 0,
        });
      }
      break;
    }
    if (touching.length > 1) shareSupportLoads(touching);
    const transfer = new Map<Body, number>();
    for (const c of touching) {
      function record(self: Body, other: Body, sign: number) {
        if (self === wall) return;
        if (c.impulse > 0)
          self.track.events.push({
            seconds,
            other: ids.get(other) ?? null,
            impulse: (sign * c.impulse) / 1000,
          });
        if (!c.stop) transfer.set(self, (transfer.get(self) ?? 0) + (sign * c.force) / 1000);
      }
      record(c.lower, c.upper, -1);
      record(c.upper, c.lower, 1);
    }
    for (const s of bodies) {
      if (Math.abs(s.velocity) < 8 * tolerance) s.velocity = 0;
      if (Math.abs(s.acceleration) < 8 * tolerance) s.acceleration = 0;
      s.track.maxSpeed = Math.max(s.track.maxSpeed, Math.abs(s.velocity));
      s.track.segments.push({
        seconds,
        position: s.position,
        velocity: s.velocity,
        acceleration: s.acceleration,
        transfer: transfer.get(s) ?? 0,
      });
    }
    if (seconds >= duration) break;
    let dt = Infinity;
    for (const c of contacts) dt = Math.min(dt, arrival(c));
    const remaining = duration - seconds;
    for (const s of bodies) advance(s, Math.min(dt, remaining));
    if (dt > remaining) {
      if (
        !justAfter(dt, remaining) ||
        !contacts.some((c) => Math.abs(gap(c)) <= distanceTolerance && speed(c) < 0)
      )
        break;
      seconds = duration;
    } else seconds += dt;
  }
  return solids.map((s, i) => ({ ...s, impact: bodies[i]!.track }));
}

function segmentAt(track: ImpactTrack, seconds: number) {
  let lo = 0,
    hi = track.segments.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    const start = track.segments[mid]!.seconds;
    if (start > seconds && !justAfter(start, seconds)) hi = mid;
    else lo = mid;
  }
  return track.segments[lo]!;
}
export function impactMotion(track: ImpactTrack, seconds: number): Motion {
  const s = segmentAt(track, seconds);
  const dt = Math.max(0, seconds - s.seconds);
  return {
    position: travel(s, dt),
    velocity: s.velocity + s.acceleration * dt,
    acceleration: s.acceleration,
  };
}
export function contactLoad(solid: Solid, seconds: number): Vector3 {
  const result: Vector3 = [0, 0, 0];
  if (solid.impact) result[solid.impact.axis] = segmentAt(solid.impact, seconds).transfer;
  return result;
}
export function unresolved(solid: Solid, seconds: number) {
  return seconds >= (solid.impact?.incompleteFrom ?? Infinity);
}
