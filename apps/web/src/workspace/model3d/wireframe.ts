import { stitchedFaces } from './solids';
import { dot, type Vector3 } from '@opsis/schema';
import { normal, unit, type Solid } from './geometry';

type Segment = [Vector3, Vector3];
const prepared = new WeakMap<Solid, Segment[]>();

/** Join matching vertices despite rotation roundoff. A common edge in a flat
 * face is a triangulation seam and would draw a diagonal across every box. */
export function wireEdges(solid: Solid): Segment[] {
  const prior = prepared.get(solid);
  if (prior) return prior;
  const edges = new Map<string, { line: Segment; normal: Vector3; seam: boolean }>();
  const key = (v: Vector3) => v.map((n) => Math.round(n * 1e7)).join(',');
  for (const face of stitchedFaces(solid)) {
    const n = unit(normal(face));
    const keys = face.map(key);
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const a = keys[i]!,
        b = keys[j]!;
      const id = a < b ? a + '|' + b : b + '|' + a;
      const edge = edges.get(id);
      if (!edge) edges.set(id, { line: [face[i]!, face[j]!], normal: n, seam: false });
      else edge.seam = dot(edge.normal, n) > 1 - 1e-9;
    }
  }
  const lines = [...edges.values()].filter((edge) => !edge.seam).map((edge) => edge.line);
  prepared.set(solid, lines);
  return lines;
}
export function paintWireframe(
  ctx: CanvasRenderingContext2D,
  solids: Solid[],
  project: (p: Vector3) => Vector3,
  selected: string | null,
  ratio: number,
) {
  for (const solid of solids) {
    const active = solid.part.id === selected;
    ctx.strokeStyle = active ? '#ffdf89' : solid.part.color;
    ctx.lineWidth = ratio * (active ? 2 : 1.35);
    ctx.beginPath();
    for (const [a, b] of wireEdges(solid)) {
      const [x, y] = project(a),
        [u, v] = project(b);
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
    }
    ctx.stroke();
  }
}
