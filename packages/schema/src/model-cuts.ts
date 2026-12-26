import { resolvedSize, type ModelPart, type ModelScene, type Vector3 } from './model-scene';
import { cross, dot, rotate } from './model-vectors';

function envelope(part: ModelPart, scene: ModelScene) {
  const size = resolvedSize(part, scene.parts);
  const axes: Vector3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const directions = axes.map((axis) => rotate(axis, part.rotation));
  const radius = (axis: Vector3) =>
    directions.reduce((sum, v, i) => sum + (Math.abs(dot(v, axis)) * size[i]!) / 2, 0);
  return { directions, radius };
}

/** A separating axis proves that a tool cannot cut its target. Overlapping
 * envelopes alone do not prove that curved surfaces actually intersect. */
function misses(part: ModelPart, tool: ModelPart, scene: ModelScene) {
  const base = envelope(part, scene),
    cutter = envelope(tool, scene);
  const axes = [
    ...base.directions,
    ...cutter.directions,
    ...base.directions.flatMap((u) => cutter.directions.map((v) => cross(u, v))),
  ];
  const displacement: Vector3 = [
    part.position[0] - tool.position[0],
    part.position[1] - tool.position[1],
    part.position[2] - tool.position[2],
  ];
  return axes.some((axis) => {
    const length = Math.hypot(...axis);
    return (
      length > 1e-10 &&
      Math.abs(dot(displacement, axis)) > base.radius(axis) + cutter.radius(axis) + length * 1e-8
    );
  });
}

/** Apply only to generated edits. Manual work may intentionally move a tool
 * out of contact. Such a prior separation must not block unrelated edits. */
export function missedCut(before: ModelScene, after: ModelScene) {
  for (const body of after.parts) {
    if (!body.operation) continue;
    const tool = after.parts.find((p) => p.id === body.operation?.tool);
    if (!tool || !misses(body, tool, after)) continue;
    const prior = before.parts.find((p) => p.id === body.id);
    const oldTool = before.parts.find((p) => p.id === tool.id);
    if (prior?.operation?.tool === tool.id && oldTool && misses(prior, oldTool, before)) continue;
    return (
      tool.id +
      ' misses ' +
      body.id +
      '. Align their positions and rotations so their volumes overlap.'
    );
  }
  return null;
}
