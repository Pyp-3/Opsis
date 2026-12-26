import type { Vector3 } from '@opsis/schema';
import { properties } from './engineering';
import { add, type Solid, type Triangle } from './geometry';

// The axial force is linear along the bar. At each corner, bending adds
// quadratic terms. Opposing gravity and tip loads can put a peak away from
// the clamp, so test the stationary point as well as both ends.
function peakStress(constant: number, linear: number, quadratic: number) {
  const peak = Math.max(Math.abs(constant), Math.abs(constant + linear + quadratic));
  const t = -linear / (2 * quadratic);
  return t > 0 && t < 1
    ? Math.max(peak, Math.abs(constant + linear * t + quadratic * t * t))
    : peak;
}

// Quasi-static, small-strain Euler–Bernoulli estimate for a rectangular bar.
// Tip loads act at the free face center. E is in N/mm², lengths in mm.
function cantilever(solid: Solid, gravity: number, transferred: Vector3) {
  const { part } = solid;
  const spec = part.elasticity;
  if (
    !spec ||
    part.shape !== 'box' ||
    part.operation ||
    part.joint ||
    part.rotation.some((angle) => angle !== 0)
  )
    return null;
  const { size, mass } = properties(solid);
  if (!mass) return null;
  const [axis, u, v] = ({ X: [0, 1, 2], Y: [1, 2, 0], Z: [2, 0, 1] } as const)[spec.axis];
  const sign = spec.fixed === 'negative' ? 1 : -1;
  const length = size[axis],
    area = size[u] * size[v];
  const modulus = spec.modulus * 1000;
  const tip = add(part.load?.force ?? [0, 0, 0], transferred);
  const weight: Vector3 = [0, -mass * gravity, 0];
  const strain = (sign * (tip[axis] + weight[axis])) / (modulus * area);
  let stress = 0;
  for (const du of [-1, 1])
    for (const dv of [-1, 1]) {
      // t is the fraction of the beam beyond the section toward the free end.
      // Bending stress is M times half-depth divided by I = area * depth²/12.
      const bending = (force: Vector3) =>
        (6 * length * ((du * force[u]) / size[u] + (dv * force[v]) / size[v])) / area;
      stress = Math.max(
        stress,
        peakStress(
          (sign * tip[axis]) / area,
          (sign * weight[axis]) / area + bending(tip),
          bending(weight) / 2,
        ),
      );
    }

  function flexure(direction: 0 | 1 | 2) {
    const rigidity = (modulus * area * size[direction] ** 2) / 12;
    const point = tip[direction],
      distributed = weight[direction] / length;
    const offset = (x: number) =>
      (x *
        x *
        ((point * (3 * length - x)) / 6 +
          (distributed * (6 * length ** 2 - 4 * length * x + x * x)) / 24)) /
      rigidity;
    const slope = (x: number) =>
      (x *
        ((point * (2 * length - x)) / 2 +
          (distributed * (3 * length ** 2 - 3 * length * x + x * x)) / 6)) /
      rigidity;
    // The slope can also peak where a distributed load cancels tip moment.
    const stationary = length + (2 * point) / distributed;
    const peak = Math.max(
      Math.abs(slope(length)),
      stationary > 0 && stationary < length ? Math.abs(slope(stationary)) : 0,
    );
    return { offset, slope, peak };
  }
  const a = flexure(u),
    b = flexure(v);
  function displacement(x: number) {
    const delta: Vector3 = [0, 0, 0];
    delta[axis] = (x * (tip[axis] + weight[axis] * (1 - x / (2 * length)))) / (modulus * area);
    delta[u] = a.offset(x);
    delta[v] = b.offset(x);
    return delta;
  }
  // Model applicability checks, not material strength thresholds.
  const maxSlope = Math.hypot(a.peak, b.peak);
  const maxStrain = stress / modulus;
  const valid = maxStrain <= 0.01 && maxSlope <= 0.1;
  const result = { stress, strain, displacement: displacement(length), valid };
  const maxScale = Math.min(0.1 / maxStrain, 0.35 / maxSlope);

  function section(x: number, scale: number) {
    const movement = displacement(x);
    const corner = (du: number, dv: number) => {
      const point: Vector3 = [...part.position];
      const y = (du * size[u]) / 2,
        z = (dv * sign * size[v]) / 2;
      // Keep the section perpendicular to the displaced centerline to
      // first order. Reversing the support reverses both slopes and winding.
      const tilt = sign * (a.slope(x) * y + b.slope(x) * z);
      point[axis] += sign * (x - length / 2) + scale * (movement[axis] - tilt);
      point[u] += y + scale * movement[u];
      point[v] += z + scale * movement[v];
      return point;
    };
    return [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)] as const;
  }
  return { result, maxScale, length, section };
}

export function deformationAt(solid: Solid, gravity: number, transferred: Vector3) {
  return cantilever(solid, gravity, transferred)?.result ?? null;
}

/** Preview only. Contact tests, mass, and CAD exports keep the unstressed solid. */
export function deform(
  solid: Solid,
  gravity: number,
  transferred: Vector3,
  magnification: number,
): Solid {
  if (!(magnification > 0)) return solid;
  const beam = cantilever(solid, gravity, transferred);
  if (!beam?.result.valid || !beam.result.stress) return solid;
  const scale = Math.min(magnification, beam.maxScale);
  const faces: Triangle[] = [];
  function quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3) {
    faces.push([a, b, c], [a, c, d]);
  }
  let ring = beam.section(0, scale);
  quad(ring[3], ring[2], ring[1], ring[0]);
  const steps = 24;
  for (let i = 1; i <= steps; i++) {
    const next = beam.section((beam.length * i) / steps, scale);
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      quad(ring[j]!, ring[k]!, next[k]!, next[j]!);
    }
    ring = next;
  }
  quad(...ring);
  return { ...solid, faces };
}
