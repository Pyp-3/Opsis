import type { Vector3 as V } from './model-scene';

// Shared XYZ rotation convention for model previews and proposal checks.
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = ([a, b, c]: V, [x, y, z]: V): V => [
  b * z - c * y,
  c * x - a * z,
  a * y - b * x,
];
export const radians = (degrees: number) => (degrees * Math.PI) / 180;
export function rotate([x, y, z]: V, angles: V): V {
  const [a, b, c] = angles;
  const turn = (v: number, w: number, d: number): [number, number] => {
    const s = Math.sin(radians(d)),
      t = Math.cos(radians(d));
    return [v * t - w * s, v * s + w * t];
  };
  [y, z] = turn(y, z, a);
  [z, x] = turn(z, x, b);
  [x, y] = turn(x, y, c);
  return [x, y, z];
}
