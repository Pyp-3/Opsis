import { stitchedFaces } from './solids';
import {
  MAX_MESH_FACES,
  ModelSceneSchema,
  modelPart,
  type ModelPart,
  type Vector3,
} from '@opsis/schema';
import { bounds, normal, unit, type Solid, type Triangle } from './geometry';

export const MAX_CAD_BYTES = 2 * 1024 * 1024;
function invalid(): never {
  throw new Error('Choose a complete binary or ASCII STL, or a 3DFACE DXF in millimetres.');
}
function checkedCount(n: number) {
  if (n > MAX_MESH_FACES)
    throw new Error('Import up to ' + MAX_MESH_FACES + ' triangles per scene.');
}
function parseSTL(buffer: ArrayBuffer): Triangle[] {
  const data = new DataView(buffer);
  const count = buffer.byteLength >= 84 ? data.getUint32(80, true) : 0;
  if (84 + count * 50 === data.byteLength) {
    checkedCount(count);
    const point = (i: number): Vector3 => [
      data.getFloat32(i, true),
      data.getFloat32(i + 4, true),
      data.getFloat32(i + 8, true),
    ];
    return Array.from({ length: count }, (_, i) => {
      const offset = 96 + i * 50;
      return [point(offset), point(offset + 12), point(offset + 24)];
    });
  }
  const lines = new TextDecoder()
    .decode(buffer)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (
    !/^solid(\s|$)/i.test(lines.shift() ?? '') ||
    !/^endsolid(\s|$)/i.test(lines.pop() ?? '') ||
    lines.length % 7
  )
    invalid();
  checkedCount(lines.length / 7);
  function read(index: number): Vector3 {
    const [label, x, y, z, extra] = lines[index]!.split(/\s+/);
    if (label?.toLowerCase() !== 'vertex' || extra !== undefined || z === undefined) invalid();
    return [Number(x), Number(y), Number(z)];
  }
  const result: Triangle[] = [];
  for (let i = 0; i < lines.length; i += 7) {
    if (
      !/^facet\s+normal\s/i.test(lines[i]!) ||
      !/^outer\s+loop$/i.test(lines[i + 1]!) ||
      !/^endloop$/i.test(lines[i + 5]!) ||
      !/^endfacet$/i.test(lines[i + 6]!)
    )
      invalid();
    result.push([read(i + 2), read(i + 3), read(i + 4)]);
  }
  return result;
}

/** Read the 3DFACE subset only. Refuse mixed entity sets instead of losing geometry. */
function parseDXF(buffer: ArrayBuffer): Triangle[] {
  const lines = new TextDecoder()
    .decode(buffer)
    .trim()
    .split(/\r?\n/)
    .map((s) => s.trim());
  if (lines.length % 2 || lines.at(-1) !== 'EOF') invalid();
  const result: Triangle[] = [];
  let entities = false;
  for (let i = 0; i < lines.length; i += 2) {
    const key = lines[i],
      value = lines[i + 1];
    if (key === '9' && value === '$INSUNITS' && lines[i + 3] !== '4')
      throw new Error('Convert DXF units to millimetres before importing.');
    if (key === '2' && value === 'ENTITIES') {
      entities = true;
      continue;
    }
    if (!entities || key !== '0') continue;
    if (value === 'ENDSEC') {
      entities = false;
      continue;
    }
    if (value !== '3DFACE') invalid();
    const coords = new Map<number, number>();
    while (i + 2 < lines.length && lines[i + 2] !== '0') {
      i += 2;
      if (lines[i + 1] === '') invalid();
      coords.set(Number(lines[i]), Number(lines[i + 1]));
    }
    const vertex = (k: number): Vector3 => [
      coords.get(10 + k) ?? NaN,
      coords.get(20 + k) ?? NaN,
      coords.get(30 + k) ?? NaN,
    ];
    const a = vertex(0),
      b = vertex(1),
      c = vertex(2),
      d = vertex(3);
    result.push([a, b, c]);
    if (coords.has(13) && d.some((x, k) => x !== c[k])) result.push([a, c, d]);
    checkedCount(result.length);
  }
  return result;
}

export function readCAD(buffer: ArrayBuffer, fileName: string, id: string): ModelPart {
  if (buffer.byteLength > MAX_CAD_BYTES) throw new Error('Import a file up to 2 MiB.');
  const faces = /\.dxf$/i.test(fileName) ? parseDXF(buffer) : parseSTL(buffer);
  if (!faces.length || faces.some((f) => f.some((v) => !v.every(Number.isFinite)))) invalid();
  const base = modelPart(id, 'box', 0);
  const { center, size } = bounds([{ part: base, faces }]);
  const indices = new Map<string, number>();
  const vertices: Vector3[] = [];
  function index(v: Vector3) {
    const key = v.join(',');
    const known = indices.get(key);
    if (known !== undefined) return known;
    const i = vertices.length;
    const coord = (axis: 0 | 1 | 2) =>
      Math.min(1, Math.max(-1, ((v[axis] - center[axis]) * 2) / size[axis]));
    vertices.push([coord(0), coord(1), coord(2)]);
    indices.set(key, i);
    return i;
  }
  const triangles = faces.map(([a, b, c]) => [index(a), index(b), index(c)]);
  const checked = ModelSceneSchema.safeParse({
    version: 1,
    parts: [
      {
        ...base,
        shape: 'mesh',
        name: fileName.slice(0, 64),
        size,
        position: center,
        mesh: { vertices, faces: triangles },
      },
    ],
  });
  if (!checked.success)
    throw new Error('Use a closed, outward mesh with nonzero dimensions within model limits.');
  return checked.data.parts[0]!;
}

export function writeSTL(solids: Solid[]) {
  const surfaces = solids.map(stitchedFaces);
  const count = surfaces.reduce((n, f) => n + f.length, 0);
  const buffer = new ArrayBuffer(84 + 50 * count);
  const data = new DataView(buffer);
  new Uint8Array(buffer).set(new TextEncoder().encode('Opsis | mm | Y up'));
  data.setUint32(80, count, true);
  let offset = 84;
  for (const faces of surfaces)
    for (const face of faces) {
      for (const v of [unit(normal(face)), ...face])
        for (const x of v) {
          data.setFloat32(offset, Math.abs(x) < 1e-9 ? 0 : x, true);
          offset += 4;
        }
      offset += 2;
    }
  return buffer;
}

export function writeDXF(solids: Solid[]) {
  const lines: (number | string)[] = [
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$ACADVER',
    1,
    'AC1009',
    0,
    'ENDSEC',
    0,
    'SECTION',
    2,
    'ENTITIES',
  ];
  solids.forEach((solid, index) => {
    const faces = stitchedFaces(solid);
    for (const [a, b, c] of faces) {
      lines.push(0, '3DFACE', 8, 'PART_' + (index + 1));
      [a, b, c, c].forEach((v, i) => lines.push(10 + i, v[0], 20 + i, v[1], 30 + i, v[2]));
    }
  });
  lines.push(0, 'ENDSEC', 0, 'EOF', '');
  return lines.join('\r\n');
}
