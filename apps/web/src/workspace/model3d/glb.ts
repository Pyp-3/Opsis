import { normal, unit, type Solid } from './geometry';

/** glTF 2.0 uses metres, linear base colors and a four-byte aligned JSON chunk. */
export function writeGLB(solids: Solid[]) {
  const bytes = solids.reduce((sum, s) => sum + s.faces.length * 3 * 24, 0);
  const geometry = new ArrayBuffer(bytes);
  const floats = new DataView(geometry);
  const views: { buffer: number; byteOffset: number; byteLength: number; target: number }[] = [];
  const accessors: object[] = [];
  let offset = 0;
  const meshes = solids.map(({ part, faces }, i) => {
    for (const positions of [true, false]) {
      const begin = offset;
      const min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (const face of faces) {
        const n = unit(normal(face));
        for (const v of face)
          for (const k of [0, 1, 2] as const) {
            const x = Math.fround(positions ? v[k] / 1000 : n[k]);
            floats.setFloat32(offset, x, true);
            offset += 4;
            min[k] = Math.min(min[k]!, x);
            max[k] = Math.max(max[k]!, x);
          }
      }
      accessors.push({
        bufferView: views.length,
        componentType: 5126,
        type: 'VEC3',
        count: faces.length * 3,
        ...(positions ? { min, max } : {}),
      });
      views.push({ buffer: 0, byteOffset: begin, byteLength: offset - begin, target: 34962 });
    }
    return {
      name: part.name,
      primitives: [{ attributes: { POSITION: i * 2, NORMAL: i * 2 + 1 }, material: i }],
    };
  });
  const materials = solids.map(({ part }) => {
    const rgb = [1, 3, 5].map((k) => {
      const c = parseInt(part.color.slice(k, k + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return {
      name: part.material ?? part.name,
      pbrMetallicRoughness: {
        baseColorFactor: [...rgb, 1],
        metallicFactor: ['steel', 'aluminum'].includes(part.material ?? '') ? 1 : 0,
        roughnessFactor: 0.6,
      },
    };
  });
  const nodes = solids.map(({ part }, mesh) => ({
    mesh,
    name: part.name,
    extras: { assembly: part.assembly },
  }));
  const json = new TextEncoder().encode(
    JSON.stringify({
      asset: { version: '2.0', generator: 'Opsis' },
      scene: 0,
      scenes: [{ nodes: nodes.map((_, i) => i) }],
      nodes,
      meshes,
      materials,
      buffers: [{ byteLength: bytes }],
      bufferViews: views,
      accessors,
    }),
  );
  const aligned = Math.ceil(json.length / 4) * 4;
  const total = 28 + aligned + bytes;
  const out = new ArrayBuffer(total);
  const header = new DataView(out);
  [0x46546c67, 2, total, aligned, 0x4e4f534a].forEach((n, i) => header.setUint32(i * 4, n, true));
  new Uint8Array(out, 20, aligned).fill(32).set(json);
  header.setUint32(20 + aligned, bytes, true);
  header.setUint32(24 + aligned, 0x004e4942, true);
  new Uint8Array(out, 28 + aligned).set(new Uint8Array(geometry));
  return out;
}
