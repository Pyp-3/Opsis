import type { Vector3 as V } from '@opsis/schema';
import { lightMeter, surfaceNormals } from './lighting';
import { bounds, cross, dot, radians, subtract, type Solid } from './geometry';

export const homeView = { yaw: 32, pitch: 26, zoom: 1, x: 0, y: 0 };
export type Camera = typeof homeView;

// Screen coordinates are fractions of the viewport, including any previous pan.
export function zoomAt(view: Camera, factor: number, x = 0.5, y = 0.5): Camera {
  const zoom = Math.max(0.1, Math.min(40, view.zoom * factor));
  const shift = 1 - zoom / view.zoom;
  return {
    ...view,
    zoom,
    x: view.x + (x - 0.5 - view.x) * shift,
    y: view.y + (y - 0.5 - view.y) * shift,
  };
}

/** Orthographic millimetre space. Larger Z in the camera basis is nearer the reader. */
export function projection(
  solids: Solid[],
  camera: Camera,
  width: number,
  height: number,
  frame = bounds(solids),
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

  const extent = (axis: V) =>
    size[0] * Math.abs(axis[0]) + size[1] * Math.abs(axis[1]) + size[2] * Math.abs(axis[2]);
  // Project the bounding box on both axes, including the motion envelope.
  const pixels =
    Math.min(
      (width * 0.82) / Math.max(0.001, extent(right)),
      (height * 0.69) / Math.max(0.001, extent(up)),
    ) * camera.zoom;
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
  frame = bounds(solids),
) {
  const { width, height, data } = image;
  const { project, forward, up, right } = projection(solids, camera, width, height, frame);
  const light = lightMeter(forward, up, right);
  const depth = new Float32Array(width * height).fill(-Infinity);
  const hit = new Int16Array(width * height).fill(-1);
  for (const [index, solid] of solids.entries()) {
    const color = parseInt(solid.part.color.slice(1), 16);
    const r = color >> 16,
      g = (color >> 8) & 255,
      b = color & 255;
    const normals = surfaceNormals(solid);
    for (const [faceIndex, face] of solid.faces.entries()) {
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
      if (xmin > xmax || ymin > ymax) continue;
      const [a0, a1, a2] = normals[faceIndex]!;
      const first = light(a0);
      const du = a0 === a1 ? 0 : light(a1) - first,
        dv = a0 === a2 ? 0 : light(a2) - first;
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
          const intensity = first + du * u + dv * v;
          data[k * 4] = r * intensity;
          data[k * 4 + 1] = g * intensity;
          data[k * 4 + 2] = b * intensity;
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
