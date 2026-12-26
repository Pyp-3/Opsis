import type { Vector3 as V } from '@opsis/schema';
import { bounds, cross, dot, normal, radians, subtract, unit, type Solid } from './geometry';

export const homeView = { yaw: 32, pitch: 26, zoom: 1, x: 0, y: 0 };
export type Camera = typeof homeView;

/** Orthographic millimetre space. Larger Z in the camera basis is nearer the reader. */
export function projection(
  solids: Solid[],
  camera: Camera,
  width: number,
  height: number,
  frame: ReturnType<typeof bounds> & { fit?: boolean } = bounds(solids),
) {
  const { size, center } = frame;
  const yaw = radians(camera.yaw),
    pitch = radians(camera.pitch);
  const right: V = [Math.cos(yaw), 0, -Math.sin(yaw)];
  const forward: V = [
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch),
  ];
  const up = cross(forward, right);
  const span = Math.max(1, Math.hypot(...size));
  const extent = (axis: V) =>
    size[0] * Math.abs(axis[0]) + size[1] * Math.abs(axis[1]) + size[2] * Math.abs(axis[2]);
  const pixels = frame.fit
    ? Math.min((width * 0.82) / extent(right), (height * 0.69) / extent(up)) * camera.zoom
    : (Math.min(width, height) * 0.82 * camera.zoom) / span;
  const project = (point: V): V => {
    const p = subtract(point, center);
    return [
      width * (0.5 + camera.x) + dot(p, right) * pixels,
      height * (0.5 + camera.y) - dot(p, up) * pixels,
      dot(p, forward),
    ];
  };
  return { project, forward, right, up, pixels };
}

/** A small depth buffer works in WebViews without GPU acceleration. Picking reads
 * exactly the same visibility result as drawing, including intersecting objects. */
export function renderModel(
  solids: Solid[],
  camera: Camera,
  image: ImageData,
  selected: string | null,
  frame: ReturnType<typeof bounds> & { fit?: boolean } = bounds(solids),
) {
  const { width, height, data } = image;
  const { project, forward, up, right } = projection(solids, camera, width, height, frame);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const hit = new Int16Array(width * height).fill(-1);
  for (const [index, solid] of solids.entries()) {
    const color = parseInt(solid.part.color.slice(1), 16);
    for (const face of solid.faces) {
      const n = unit(normal(face));
      const light = 0.5 + 0.32 * dot(n, forward) + 0.28 * dot(n, up) - 0.17 * dot(n, right);
      const r = (color >> 16) * light,
        g = ((color >> 8) & 255) * light,
        b = (color & 255) * light;
      const [x, y, z] = project(face[0]),
        [x1, y1, z1] = project(face[1]),
        [x2, y2, z2] = project(face[2]);
      const a = x1 - x,
        c = y1 - y,
        d = y2 - y,
        e = x2 - x,
        det = a * d - e * c;
      if (Math.abs(det) < 1e-8) continue;
      const xmin = Math.max(0, Math.ceil(Math.min(x, x1, x2))),
        xmax = Math.min(width - 1, Math.max(x, x1, x2));
      const ymin = Math.max(0, Math.ceil(Math.min(y, y1, y2))),
        ymax = Math.min(height - 1, Math.max(y, y1, y2));
      for (let j = ymin; j <= ymax; j++)
        for (let i = xmin; i <= xmax; i++) {
          const u = ((i - x) * d - (j - y) * e) / det,
            v = ((j - y) * a - (i - x) * c) / det;
          if (u < -1e-8 || v < -1e-8 || u + v > 1.00000001) continue;
          const k = j * width + i,
            at = z + (z1 - z) * u + (z2 - z) * v;
          if (depth[k]! >= at) continue;
          hit[k] = index;
          depth[k] = at;
          data[k * 4] = r;
          data[k * 4 + 1] = g;
          data[k * 4 + 2] = b;
          data[k * 4 + 3] = 255;
        }
    }
  }
  const active = solids.findIndex((item) => item.part.id === selected);
  if (active >= 0)
    for (let k = 0; k < hit.length; k++) {
      if (
        hit[k] !== active ||
        (hit[k - 1] === active &&
          hit[k + 1] === active &&
          hit[k - width] === active &&
          hit[k + width] === active)
      )
        continue;
      data[k * 4] = 255;
      data[k * 4 + 1] = 226;
      data[k * 4 + 2] = 144;
    }
  return hit;
}
