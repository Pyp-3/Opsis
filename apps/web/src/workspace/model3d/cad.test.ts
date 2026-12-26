import { it, expect } from 'vitest';
import { modelPart, ModelSceneSchema, type ModelPart } from '@opsis/schema';
import { buildSolids } from './solids';
import { properties, assemblyMass, billOfMaterials } from './engineering';
import { writeSTL, writeDXF, readCAD } from './cad';
import { writeGLB } from './glb';

const box: ModelPart = { ...modelPart('a', 'box', 0), material: 'steel' };
const solids = buildSolids([box]);
const buffer = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

it('integrates surface, volume and mass around a translated origin, with a safe parts list', () => {
  const second: ModelPart = { ...box, id: 'b', name: '=1+1', position: [10000, 50, -20] };
  const items = buildSolids([box, second]).map(properties);
  expect(items[0]!.volume).toBeCloseTo(1000000);
  expect(items[0]!.area).toBe(60000);
  expect(items[0]!.mass).toBeCloseTo(7.85);
  expect(assemblyMass(items)?.center[0]).toBeCloseTo(5000);
  expect(assemblyMass(items)?.center[2]).toBeCloseTo(-10);
  expect(assemblyMass([{ ...items[0]!, mass: null }])).toBe(null);
  expect(billOfMaterials(items)).toContain('"\'=1+1"');
});

it('round trips millimetre solids through STL and DXF with indexed closed geometry', () => {
  const stl = writeSTL(solids);
  expect(new DataView(stl).getUint32(80, true)).toBe(16);
  expect(stl.byteLength).toBe(884);
  const ascii =
    'solid Box\n' +
    solids[0]!.faces
      .map(
        (face) =>
          'facet normal 0 0 0\nouter loop\n' +
          face.map((v) => 'vertex ' + v.join(' ')).join('\n') +
          '\nendloop\nendfacet',
      )
      .join('\n') +
    '\nendsolid Box\n';
  for (const imported of [
    readCAD(stl, 'box.stl', 'b'),
    readCAD(buffer(ascii), 'box.stl', 'c'),
    readCAD(buffer(writeDXF(solids)), 'box.dxf', 'd'),
  ]) {
    expect(imported.mesh?.faces).toHaveLength(16);
    expect(imported.position).toEqual(box.position);
    expect(properties(buildSolids([imported])[0]!).volume).toBeCloseTo(1000000);
    expect(
      ModelSceneSchema.safeParse({
        version: 1,
        parts: [box, { ...imported, operation: { kind: 'subtract', tool: 'a' } }],
      }).success,
    ).toBe(false);
  }
});

it('rejects corrupt, open and oversized meshes and unsupported DXF entities', () => {
  const stl = writeSTL(solids);
  expect(() => readCAD(stl.slice(0, -1), 'box.stl', 'b')).toThrow();
  const data = new DataView(stl);
  data.setUint32(80, 15, true);
  expect(() => readCAD(stl.slice(0, -50), 'box.stl', 'b')).toThrow(/closed/);
  data.setUint32(80, 16, true);
  data.setFloat32(96, NaN, true);
  expect(() => readCAD(stl, 'box.stl', 'b')).toThrow();
  expect(() => readCAD(new ArrayBuffer(2097153), 'box.stl', 'b')).toThrow(/2 MiB/);
  expect(() =>
    readCAD(buffer(writeDXF(solids).replace('3DFACE', 'LINE')), 'box.dxf', 'b'),
  ).toThrow();
});

it('writes aligned binary glTF with metre positions, normals and one colored node per solid', () => {
  const glb = writeGLB(solids);
  const data = new DataView(glb);
  expect(data.getUint32(0, true)).toBe(0x46546c67);
  expect(data.getUint32(8, true)).toBe(glb.byteLength);
  const length = data.getUint32(12, true);
  expect(length % 4).toBe(0);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, length)));
  expect(json.nodes[0].name).toBe(box.name);
  expect(json.accessors[0].max[1]).toBeCloseTo(0.1);
  expect(json.accessors[1].count).toBe(48);
  expect(json.materials[0].pbrMetallicRoughness.metallicFactor).toBe(1);
  expect(data.getUint32(20 + length, true)).toBe(48 * 24);
  expect(data.getFloat32(28 + length, true)).toBeCloseTo(0.05);
});

it('round trips the seam of a through cut and a sphere pole through mesh exchange', () => {
  const base: ModelPart = { ...box, operation: { kind: 'subtract', tool: 'b' } };
  const tool: ModelPart = { ...box, id: 'b', size: [20, 200, 20] };
  for (const body of [buildSolids([base, tool]), buildSolids([modelPart('ball', 'sphere', 0)])]) {
    for (const mesh of [
      readCAD(writeSTL(body), 'body.stl', 'mesh'),
      readCAD(buffer(writeDXF(body)), 'body.dxf', 'mesh'),
    ]) {
      expect(properties(buildSolids([mesh])[0]!).volume).toBeCloseTo(
        properties(body[0]!).volume,
        0,
      );
    }
  }
});

it('round trips a concentric bored wheel and shaft without exhausting the import budget', () => {
  const shaft: ModelPart = {
    ...modelPart('shaft', 'cylinder', 0),
    position: [0, 0, 0],
    rotation: [0, 0, 90],
    size: [20, 160, 20],
  };
  const wheel: ModelPart = {
    ...shaft,
    id: 'wheel',
    size: [60, 15, 60],
    operation: { kind: 'subtract', tool: 'bore' },
  };
  const body = buildSolids([shaft, wheel, { ...shaft, id: 'bore', size: [20, 25, 20] }]);
  const annulus = properties(body[1]!);
  expect(annulus.volume).toBeCloseTo(16 * Math.sin(Math.PI / 16) * (30 ** 2 - 10 ** 2) * 15);
  expect(annulus.area).toBeCloseTo(
    32 * Math.sin(Math.PI / 16) * 800 + 64 * Math.sin(Math.PI / 32) * 40 * 15,
  );
  for (const file of [
    readCAD(writeSTL(body), 'wheel.stl', 'wheel'),
    readCAD(buffer(writeDXF(body)), 'wheel.dxf', 'wheel'),
  ]) {
    expect(properties(buildSolids([file])[0]!).volume).toBeCloseTo(
      annulus.volume + properties(body[0]!).volume,
      1,
    );
  }
});

it('keeps the centroid inside a thin remnant far from the original center', () => {
  const large: ModelPart = { ...box, size: [100000, 100000, 100000], position: [0, 0, 0] };
  const body = buildSolids([
    { ...large, operation: { kind: 'subtract', tool: 'tool' } },
    { ...large, id: 'tool', position: [0.0001, 0, 0] },
  ]);
  const item = properties(body[0]!);
  expect(item.center?.[0]).toBeCloseTo(-50000 + item.size[0] / 2, 7);
  expect(item.volume / 1e10).toBeCloseTo(item.size[0], 10);
});
