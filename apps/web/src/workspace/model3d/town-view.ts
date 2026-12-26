import type { Vector3 } from '@opsis/schema';
import { add, scale, subtract, type bounds } from './geometry';
import type { projection } from './project';
import { blockWidth, type Street, type TownLayout } from './town';

type Frame = ReturnType<typeof bounds>;
export function townFrame(a: Frame, b: Frame) {
  const low: Vector3 = [0, 0, 0],
    high: Vector3 = [0, 0, 0];
  for (const i of [0, 1, 2] as const) {
    low[i] = Math.min(a.center[i] - a.size[i] / 2, b.center[i] - b.size[i] / 2);
    high[i] = Math.max(a.center[i] + a.size[i] / 2, b.center[i] + b.size[i] / 2);
  }
  return { center: scale(add(low, high), 0.5), size: subtract(high, low), fit: true };
}

export function drawTown(
  ctx: CanvasRenderingContext2D,
  town: TownLayout,
  camera: ReturnType<typeof projection>,
  wireframe: boolean,
  ratio: number,
) {
  const { project, forward, pixels } = camera;
  const junctions = town.points.map(project);
  function lines(segments: Street[], color: string, width: number) {
    ctx.lineWidth = ratio * width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    for (const [a, b] of segments) {
      const [x, y] = junctions[a]!,
        [u, v] = junctions[b]!;
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
    }
    ctx.stroke();
  }
  ctx.save();
  // Thinner strokes keep streets and roofs distinct in a large overview.
  const pitch = (pixels * blockWidth) / ratio;
  lines(town.streets, '#799bbc', Math.min(1, pitch / 16));
  ctx.setLineDash([3 * ratio, 4 * ratio]);
  lines(town.cuts, '#ff8a78', 1.5);
  ctx.setLineDash([]);
  ctx.lineWidth = Math.min(1.25 * ratio, Math.max(0.28 * ratio, (pixels * blockWidth) / 22));
  const boxes = wireframe
    ? town.boxes
    : town.boxes.slice().sort((a, b) => (a.x - b.x) * forward[0] + (a.z - b.z) * forward[2]);
  function face(points: Vector3[], color: string) {
    if (!wireframe) ctx.beginPath();
    ctx.moveTo(points[0]![0], points[0]![1]);
    for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
    ctx.closePath();
    if (!wireframe) {
      ctx.fillStyle = color;
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.strokeStyle = pitch < 11 ? '#9de4f3b0' : '#9de4f3';
  ctx.beginPath();
  for (const { x, z, w, d, h } of boxes) {
    function corners(y: number) {
      return [
        project([x - w / 2, y, z - d / 2]),
        project([x + w / 2, y, z - d / 2]),
        project([x + w / 2, y, z + d / 2]),
        project([x - w / 2, y, z + d / 2]),
      ];
    }
    const base = corners(0),
      roof = corners(h);
    if (wireframe) {
      face(base, '');
      face(roof, '');
      for (const [i, [a, b]] of base.entries()) {
        ctx.moveTo(a, b);
        ctx.lineTo(roof[i]![0], roof[i]![1]);
      }
    } else {
      for (const i of [forward[0] > 0 ? 1 : 3, forward[2] > 0 ? 2 : 0]) {
        const j = (i + 1) % 4;
        face([base[i]!, base[j]!, roof[j]!, roof[i]!], i % 2 ? '#337696' : '#255274');
      }
      face(forward[1] >= 0 ? roof : base, '#5eaac0');
    }
  }
  if (wireframe) ctx.stroke();
  ctx.restore();
  return { junctions, ratio, width: ctx.canvas.width, height: ctx.canvas.height };
}
