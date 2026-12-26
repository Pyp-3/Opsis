import type { Town, Vector3 } from '@opsis/schema';

export type Street = [number, number];
export const blockWidth = 48;

export function sequence(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

export type TownLayout = ReturnType<typeof buildTown>;
export function buildTown(spec: Town) {
  const { columns, rows, levels, seed, crossings } = spec;
  const random = sequence(seed);
  const stride = columns + 1;
  const midX = Math.floor(columns / 2),
    midZ = Math.floor(rows / 2);
  const hub = midZ * stride + midX;
  const points: Vector3[] = [];
  const streets: Street[] = [],
    cuts: Street[] = [];
  const links = Array.from({ length: stride * (rows + 1) }, (): number[] => []);
  const boxes = [];
  let height = 0;

  function connect(a: number, b: number) {
    streets.push([a, b]);
    links[a]!.push(b);
    links[b]!.push(a);
  }

  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= columns; col++) {
      const i = points.length;
      const x = (col - columns / 2) * blockWidth,
        z = (row - rows / 2) * blockWidth;
      points.push([x, 0, z]);
      if (row < rows) connect(i, i + stride);
      if (col < columns) {
        if (col !== midX || crossings === 'open' || (crossings === 'bridge' && row === midZ))
          connect(i, i + 1);
        else cuts.push([i, i + 1]);
      }
      if (col === columns || row === rows) continue;
      const cx = x + blockWidth / 2,
        cz = z + blockWidth / 2;
      const distance = Math.hypot(cx / (blockWidth * columns), cz / (blockWidth * rows));
      const h = 4 * (1 + Math.floor(random() * levels * (1 - distance)));
      height = Math.max(height, h);
      boxes.push({ x: cx, z: cz, h, w: 18 + 16 * random(), d: 18 + 16 * random() });
    }
  }
  const frame = {
    size: [columns * blockWidth, height, rows * blockWidth] as Vector3,
    center: [0, height / 2, 0] as Vector3,
  };
  return { spec, hub, points, links, streets, cuts, boxes, frame };
}
