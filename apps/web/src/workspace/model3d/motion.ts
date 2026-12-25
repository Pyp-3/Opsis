import type { ModelPart, Vector3 } from '@opsis/schema';
import { add, bounds, mapFaces, rotate, subtract, type Solid } from './geometry';

export type Joint = NonNullable<ModelPart['joint']>;

/** Analytic positions and velocities make scrubbing and play agree at every frame.
 * The spring is a unit step with a fixed damping ratio of 0.2, from rest. */
export function displacement(joint: Joint, seconds: number) {
  const { period, travel, kind } = joint;
  const omega = (2 * Math.PI) / period,
    phase = omega * seconds;
  if (kind === 'motor')
    return { position: (360 * (seconds % period)) / period, velocity: 360 / period };
  if (kind === 'spring') {
    const damping = 0.2,
      b = Math.sqrt(1 - damping * damping);
    const decay = Math.exp(-damping * phase);
    return {
      position: travel * (1 - decay * (Math.cos(b * phase) + (damping / b) * Math.sin(b * phase))),
      velocity: (travel * omega * decay * Math.sin(b * phase)) / b,
    };
  }
  return {
    position: (travel * (1 - Math.cos(phase))) / 2,
    velocity: (travel * omega * Math.sin(phase)) / 2,
  };
}

export function pose(solids: Solid[], seconds: number): Solid[] {
  return solids.map((solid) => {
    const { part, faces } = solid;
    if (!part.joint || seconds === 0) return solid;
    const joint = part.joint;
    const delta: Vector3 = [0, 0, 0];
    delta['XYZ'.indexOf(joint.axis)] = displacement(joint, seconds).position;
    if (joint.kind === 'slider' || joint.kind === 'spring')
      return { part, faces: mapFaces(faces, (v) => add(v, delta)) };
    const pivot = add(part.position, joint.pivot);
    return { part, faces: mapFaces(faces, (v) => add(pivot, rotate(subtract(v, pivot), delta))) };
  });
}

/** Frame the entire stroke so the camera never follows the moving part. */
export function motionBounds(solids: Solid[]) {
  const envelope = solids.map(({ part, faces }): Solid => {
    const j = part.joint;
    if (!j || !faces.length) return { part, faces };
    if (j.kind === 'slider' || j.kind === 'spring') {
      const shift: Vector3 = [0, 0, 0];
      shift['XYZ'.indexOf(j.axis)] = j.travel * (j.kind === 'spring' ? 1.53 : 1);
      return { part, faces: [...faces, ...mapFaces(faces, (v) => add(v, shift))] };
    }
    const pivot = add(part.position, j.pivot);
    const i = 'XYZ'.indexOf(j.axis);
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
