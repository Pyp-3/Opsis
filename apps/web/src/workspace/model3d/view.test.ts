import { shadedSurfaces } from './lighting';
import { bounds } from './geometry';
import { expect, it } from 'vitest';
import { modelPart, type Vector3 } from '@opsis/schema';
import { buildSolids } from './solids';
import { homeView, projection, renderModel, zoomAt } from './project';
const front = { ...homeView, yaw: 0, pitch: 0 };
it('fits the projected dimensions of a microscopic face and a wide, thin strip', () => {
  for (const size of [
    [0.01, 0.01, 0.01],
    [1000, 80, 10],
  ] as Vector3[]) {
    const solids = buildSolids([{ ...modelPart('strip', 'box', 0), size }]);
    const { pixels } = projection(solids, front, 1000, 400);
    expect(Math.max((size[0] * pixels) / 1000, (size[1] * pixels) / 400)).toBeGreaterThan(0.65);
    expect(size[0] * pixels).toBeLessThan(1000);
    expect(size[1] * pixels).toBeLessThan(400);
  }
  expect(Number.isFinite(projection([], front, 500, 400).pixels)).toBe(true);
});
it('keeps the cursor on the same point when zooming or reaching a zoom limit', () => {
  const solids = buildSolids([modelPart('body', 'box', 0)]);
  const point: Vector3 = [30, 10, 15];
  const view = { ...homeView, x: -0.23, y: 0.12 };
  const [x, y] = projection(solids, view, 700, 400).project(point);
  for (const scale of [1.31, 200, 0.001]) {
    const next = zoomAt(view, scale, x / 700, y / 400);
    const [u, v] = projection(solids, next, 700, 400).project(point);
    expect(u).toBeCloseTo(x, 8);
    expect(v).toBeCloseTo(y, 8);
  }
});
it('interpolates light across a curved wall while the planar cap stays flat', () => {
  const solids = buildSolids([
    { ...modelPart('body', 'cylinder', 0), color: '#cccccc', size: [100, 100, 100] },
  ]);
  function render(pitch: number) {
    const image = {
      width: 400,
      height: 400,
      data: new Uint8ClampedArray(400 * 400 * 4),
    } as ImageData;
    renderModel(solids, { ...front, pitch }, image, null);
    const tones = new Set<number>();
    for (let x = 0; x < 400; x++) {
      const i = (200 * 400 + x) * 4;
      if (image.data[i + 3]) tones.add(image.data[i]!);
    }
    return tones.size;
  }
  expect(render(0)).toBeGreaterThan(45);
  expect(render(90)).toBe(1);
});

it('smooths curved silhouettes without changing dimensions, links or exchange meshes', () => {
  const driver = modelPart('driver', 'box', 1);
  const ball = {
    ...modelPart('ball', 'sphere', 0),
    link: { source: 'driver', axis: 'X' as const, ratio: 0.25 },
  };
  const parts = [driver, ball];
  const solids = buildSolids(parts);
  const display = shadedSurfaces(solids, parts);
  expect(display[0]).toBe(solids[0]);
  expect(display[1]!.faces.length).toBeGreaterThan(solids[1]!.faces.length);
  expect(bounds([display[1]!])).toEqual(bounds([solids[1]!]));
  expect(ball.size[0]).toBe(100);
});
