import type { ModelExport } from '@opsis/schema';
import { saveBlob } from '../../desktop';
import { MAX_CAD_BYTES, readCAD, writeDXF, writeSTL } from './cad';
import { billOfMaterials, properties } from './engineering';
import type { Solid } from './geometry';
import { writeGLB } from './glb';

export async function readMeshFile(file: File, remaining: number) {
  if (file.size > MAX_CAD_BYTES) throw new Error('Import a file up to 2 MiB.');
  const part = readCAD(await file.arrayBuffer(), file.name, crypto.randomUUID());
  if (part.mesh!.faces.length > remaining)
    throw new Error('Only ' + remaining + ' triangles remain on this page.');
  return part;
}

export async function saveModelFile(solids: Solid[], format: ModelExport) {
  const data = {
    stl: () => new Blob([writeSTL(solids)], { type: 'model/stl' }),
    dxf: () => new Blob([writeDXF(solids)], { type: 'image/vnd.dxf' }),
    glb: () => new Blob([writeGLB(solids)], { type: 'model/gltf-binary' }),
    csv: () =>
      new Blob([billOfMaterials(solids.map(properties))], { type: 'text/csv;charset=utf-8' }),
  }[format]();
  await saveBlob(data, format === 'csv' ? 'opsis-parts.csv' : 'opsis-model.' + format);
}
