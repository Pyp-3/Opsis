import { resolvedSize, rotate, type ModelScene, type Vector3 } from '@opsis/schema';

// Building a dimensioned solid to compute its elastic response requires a real
// model. A sketch of that same setup is still a legitimate request in Chat.
export function needsElasticModel(prompt: string) {
  return (
    /\b(?:build|make|create|construct|model|add)\b/i.test(prompt) &&
    /\bxyz\b|\d\s*(?:mm\s*)?(?:by|[x×])\s*\d+(?:\.\d+)?\s*(?:mm\s*)?(?:by|[x×])\s*\d/i.test(
      prompt,
    ) &&
    /\b(?:young(?:['’]s)? modulus|modulus of elasticity)\b|\d\s*gpa\b/i.test(prompt) &&
    /\b(?:axial (?:compression|extension)|deflection|strain|bending)\b/i.test(prompt) &&
    !/\b(?:2[ -]?d|sketch|drawings?|diagram|illustration|flow[ -]?chart|graph|plot|explain)\b/i.test(
      prompt,
    )
  );
}

export const elasticModelInstructions =
  'Build this physical solid via modelEdits with elasticity, the requested load and actions.analyze:true. Return empty nodes and edges, omitting drawings.';

const axes = ['X', 'Y', 'Z'] as const;
const basis: Vector3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
function worldAxis(local: Vector3, rotation: Vector3) {
  const direction = rotate(local, rotation);
  return axes.find((_, i) => Math.abs(direction[i]!) > 1 - 1e-10);
}

// Only check explicit, unambiguous constraints on new parts. A request to
// inspect an existing mechanism must never force a change in its geometry.
export function axisProblem(prompt: string, before: ModelScene, after: ModelScene) {
  const added = after.parts.filter((p) => !before.parts.some((old) => old.id === p.id));
  const edge = prompt.match(
    /\bhing(?:e|ed|ing)\s+(?:(?:along|on|at|the|its|left|right|top|bottom)\s+)*(\d+(?:\.\d+)?)\s*mm\s+edge\b/i,
  );
  if (edge) {
    const hinged = added.filter((p) => p.shape === 'box' && p.joint?.kind === 'hinge');
    const plate = hinged[0];
    if (hinged.length === 1 && plate) {
      const length = Number(edge[1]);
      const size = resolvedSize(plate, after.parts);
      const candidates = basis.filter((_, i) => Math.abs(size[i]! - length) < 1e-7);
      if (candidates.length === 1 && candidates[0]) {
        const axis = worldAxis(candidates[0], plate.rotation);
        if (axis && axis !== plate.joint?.axis)
          return `On ${plate.id} the ${length} mm edge runs along ${axis}. Use joint.axis ${axis} for this placement.`;
      }
    }
  }
  const shaft = prompt.match(/\bshaft\b[^.!?\n]{0,80}\balong\s+(?:the\s+)?([xyz])\b/i);
  if (
    !shaft ||
    !/\baxial bore\b/i.test(prompt) ||
    !/\b(?:rotate|spin|turn) (?:the )?wheel (?:around|about) (?:the |its )?shaft\b/i.test(prompt)
  )
    return;
  const cylinders = added.filter((p) => p.shape === 'cylinder');
  const bored = cylinders.filter((p) => p.operation?.kind === 'subtract');
  const wheel = bored.length === 1 ? bored[0] : undefined;
  const tool = cylinders.find((p) => p.id === wheel?.operation?.tool);
  const spindle = cylinders.find((p) => p !== wheel && p !== tool);
  const axis = axes.find((a) => a === shaft[1]?.toUpperCase());
  if (cylinders.length !== 3 || !wheel || !tool || !spindle || !axis) return;

  const [sx, , sz] = resolvedSize(spindle, after.parts);
  const [dx, length, dz] = resolvedSize(tool, after.parts);
  const [, width] = resolvedSize(wheel, after.parts);
  // Compare the largest transverse spans. Even a rotated ellipse cannot
  // pass through an opening smaller than its major diameter.
  const tooWide = Math.max(sx, sz) > Math.max(dx, dz) + 1e-7;
  if (
    tooWide ||
    length < width ||
    wheel.joint?.kind !== 'motor' ||
    wheel.joint.axis !== axis ||
    cylinders.some((p) => worldAxis([0, 1, 0], p.rotation) !== axis)
  ) {
    const rotation = { X: '[0,0,90]', Y: '[0,0,0]', Z: '[90,0,0]' }[axis];
    return `Align all three cylinders along ${axis}: use rotation ${rotation} for shaft, wheel and axial bore and put the motor on the bored wheel ${wheel.id}, axis ${axis}. Keep local sizes [diameter,length,diameter] before rotation. The shaft must fit the bore and the cut must span the wheel width.`;
  }
}

// A prescribed spring with zero travel never moves, even under an applied
// force. Restrict the repair to a changed spring and explicit loaded motion.
export function springProblem(prompt: string, before: ModelScene, after: ModelScene) {
  if (
    !/\bspring\b/i.test(prompt) ||
    !/\bunloaded (travel|equilibrium|position)\b/i.test(prompt) ||
    !/\b(motion|move|deflect|displacement|respond|response)\b/i.test(prompt) ||
    /\b(prescribed|fixed|ignore|disable|without|static)\b/i.test(prompt)
  )
    return;
  const springs = after.parts.filter((p) => p.joint?.kind === 'spring');
  const part = springs[0];
  if (springs.length !== 1 || !part?.joint || part.joint.responsive || !part.load || !part.material)
    return;
  const old = before.parts.find((p) => p.id === part.id);
  if (JSON.stringify(old?.joint) === JSON.stringify(part.joint)) return;
  if (part.load.force[axes.indexOf(part.joint.axis)] !== 0)
    return (
      'Set joint.responsive:true on ' +
      part.id +
      ' for motion under load from the unloaded spring equilibrium.'
    );
}

export const changeRestitution =
  /\b(?:set|change|adjust) (?:the )?(?:coefficient of )?restitution\b/i;

// Read a coefficient only when the reader attaches a value to the property.
// In particular, a requested sample time is not a coefficient.
export function restitutionValue(prompt: string) {
  const value =
    prompt.match(
      /\brestitution\s*(?:(?:of|is|to|=|:)\s*)?([+-]?(?:\d+(?:\.\d+)?|\.\d+)|zero)\b(?!\.\d|\s*(?:%|s\b|seconds?\b))/i,
    )?.[1] ?? prompt.match(/(?:^|\s)([+-]?(?:\d+(?:\.\d+)?|\.\d+)|zero)\s+restitution\b/i)?.[1];
  if (value) return value.toLowerCase() === 'zero' ? 0 : Number(value);
}

// An otherwise valid proposal can silently leave a requested physical effect
// turned off. Only repair explicit edits; an inspection must never add parts.
export function physicsProblem(prompt: string, before: ModelScene, after: ModelScene) {
  const added = after.parts.filter((p) => !before.parts.some((old) => old.id === p.id));
  if (!added.length && !changeRestitution.test(prompt)) return;
  const coefficient = restitutionValue(prompt);
  if (
    coefficient !== undefined &&
    coefficient >= 0 &&
    coefficient <= 1 &&
    after.restitution !== coefficient
  )
    return (
      'Set restitution to ' + coefficient + ' at the edit root for the requested impact response.'
    );
  if (
    !added.length ||
    /\b(no|without|disable|ignore|omit)\s+(?:a |any )?(?:bounce|rebound|impact|deformation|bending|deflection|strain)/i.test(
      prompt,
    )
  )
    return;
  if (/\b(bounce|bouncing|rebound)\b/i.test(prompt) && after.restitution === undefined)
    return 'Enable the requested bounce with restitution at the edit root and a responsive slider.';
  if (
    /\bcantilever\b/i.test(prompt) &&
    /\b(deflection|deformation|strain|bending)\b/i.test(prompt) &&
    !after.parts.some((p) => p.elasticity) &&
    added.some((p) => p.shape === 'box' && !p.joint && !p.operation)
  )
    return 'Specify elasticity on the cantilever, including axis, fixed end and modulus in GPa.';
}
