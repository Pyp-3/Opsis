import { changeRestitution, restitutionValue } from './model-intent.js';
import { exampleTown } from './town-example.js';
import {
  MODEL_DENSITIES,
  MODEL_EXPORTS,
  modelPart,
  type BoardRequest,
  type ModelEdits,
  type ModelPart,
  type Vector3,
} from '@opsis/schema';

type Edit = NonNullable<BoardRequest['modelEdit']>;
type Joint = NonNullable<ModelPart['joint']>;
type Patch = ModelEdits['upsert'][number];

function table(height: number): ModelPart[] {
  const parts: ModelPart[] = [
    {
      ...modelPart('table-top', 'box', 0),
      name: 'Table top',
      size: [1200, 30, 600],
      position: [0, height - 15, 0],
    },
  ];
  for (const x of [-575, 575])
    for (const z of [-275, 275]) {
      const i = parts.length;
      parts.push({
        ...modelPart('table-leg-' + i, 'box', 1),
        name: 'Leg ' + i,
        size: [50, height - 30, 50],
        position: [x, (height - 30) / 2, z],
      });
    }
  return parts.map((p) => ({ ...p, assembly: 'Table', material: 'pine' }));
}

function joint(kind: Joint['kind'], width: number): Joint {
  const turning = kind === 'hinge' || kind === 'motor';
  return {
    kind,
    axis: turning ? 'Y' : 'X',
    period: 2,
    pivot: kind === 'hinge' ? [-width / 2, 0, 0] : [0, 0, 0],
    travel: kind === 'motor' ? 360 : turning ? 90 : 30,
  };
}

function bracket(id: string, material: ModelPart['material'], motion?: Joint['kind']): ModelPart[] {
  const assembly = 'Bracket ' + id.slice(5);
  return [
    {
      ...modelPart(id, 'extrusion', 0),
      name: 'Bracket plate',
      assembly,
      material,
      size: [120, 80, 8],
      position: [0, 40, 0],
      profile: [
        [0, 0],
        [120, 0],
        [120, 60],
        [100, 80],
        [20, 80],
        [0, 60],
      ],
      operation: { kind: 'subtract', tool: id + '-bore' },
      ...(motion && { joint: joint(motion, 120) }),
    },
    {
      ...modelPart(id + '-bore', 'cylinder', 1),
      name: 'Bore',
      assembly,
      size: [30, 12, 30],
      rotation: [90, 0, 0],
      position: [0, 40, 0],
      link: { axis: 'X', source: id, ratio: 0.25 },
    },
  ];
}

const disableImpacts = /\b(?:disable|clear|remove|turn off) (?:the )?impacts?\b/i;
const analysis =
  /\b(?:impacts?|impulses?|restitution|load transfer|stress|strain|deformation|deflection|bending)\b/i;

// Shared by Demo Chat and Model. An explanation still belongs on the 2D canvas.
export function mechanismExample(text: string, scene: Edit['scene']) {
  const prompt = text.toLowerCase().replace(/\b(?:no|without) (?:a |any )?flow ?chart\b/g, '');
  if (/\b(flow ?chart|explain|2d|diagram of)\b/.test(prompt)) return;
  if (/\b(build|make|create|add)\b/.test(prompt)) {
    if (/\bbounce test\b/.test(prompt)) return 'Bounce test';
    if (/\bdrop test\b/.test(prompt)) return 'Drop test';
    if (/\bcantilever\b/.test(prompt)) return 'Cantilever';
    if (/\bhinged bracket\b/.test(prompt)) return 'Hinged bracket';
  }
  if (
    scene.parts.length &&
    (disableImpacts.test(prompt) ||
      changeRestitution.test(prompt) ||
      (analysis.test(prompt) && /\b(show|check|inspect|calculate|measure)\b/.test(prompt)))
  )
    return 'Physics';
}

function cantilever(id: string): ModelPart {
  return {
    ...modelPart(id, 'box', 0),
    name: 'Cantilever',
    material: 'aluminum',
    size: [200, 20, 10],
    position: [0, 0, 0],
    elasticity: { axis: 'X', fixed: 'negative', modulus: 69 },
    load: { force: [0, -10, 0], offset: [100, 0, 0] },
  };
}

function dropParts(id: string): ModelPart[] {
  return [
    {
      ...modelPart(id, 'box', 0),
      name: 'Steel cube',
      material: 'steel',
      size: [100, 100, 100],
      position: [0, 350, 0],
      joint: {
        kind: 'slider',
        axis: 'Y',
        pivot: [0, 0, 0],
        period: 1,
        travel: 450,
        responsive: true,
      },
      load: { force: [0, -10, 0], offset: [0, 0, 0] },
    },
    {
      ...modelPart(id + '-pad', 'box', 1),
      name: 'Landing pad',
      material: 'pine',
      size: [400, 20, 300],
      position: [0, -10, 0],
    },
  ];
}

// A small vocabulary of repeatable examples. Every example passes through the
// same batch validation and preview as a configured provider's proposal.
export function exampleEdits(text: string, { scene, selected, attached }: Edit): ModelEdits {
  const town = !attached && exampleTown(text, scene);
  if (town) return town;
  const { parts } = scene;
  const prompt = text.toLowerCase();
  const example = !attached && mechanismExample(prompt, scene);
  const part = parts.find((p) => p.id === selected);
  const material = (Object.keys(MODEL_DENSITIES) as Array<keyof typeof MODEL_DENSITIES>).find(
    (name) => prompt.split(/\W+/).includes(name.toLowerCase()),
  );
  const motion = (['hinge', 'motor', 'spring', 'slider'] as const).find((k) => prompt.includes(k));
  const actions: NonNullable<ModelEdits['actions']> = {};
  const formats = MODEL_EXPORTS.filter((format) => prompt.includes(format));
  if (formats.length && /export|save|download/.test(prompt)) actions.exports = formats;
  if (/mass|area|volume|centroid|measure|properties|weight/.test(prompt))
    actions.inspect = part && /selected|this part/.test(prompt) ? { part: part.id } : {};
  if (/distance/.test(prompt) && part)
    actions.inspect = { part: part.id, distanceTo: secondSolid(parts, part).id };
  if (
    example === 'Bounce test' ||
    example === 'Drop test' ||
    analysis.test(prompt) ||
    /collision|contact|interference|torque|reaction|\bloads?\b|\bforces?\b|physics/.test(prompt)
  )
    actions.analyze = true;
  const seconds = prompt.match(/(\d+(?:\.\d+)?)\s*(?:s|seconds?)\b/)?.[1];
  if (/simulat/.test(prompt) || (actions.analyze && seconds))
    actions.simulateAt = Number(seconds ?? 1);
  if (/explode/.test(prompt)) actions.explode = Number(prompt.match(/(\d+)%/)?.[1] ?? 60);
  const edits: ModelEdits = {
    reply: 'Review the model at rest and the requested results.',
    remove: [],
    upsert: [],
  };
  const query = Object.keys(actions).length > 0;
  if (query) edits.actions = actions;
  if (example === 'Physics') {
    if (disableImpacts.test(prompt)) {
      edits.disableImpacts = true;
      edits.reply = 'Keep contact detection and turn off impact response.';
    } else if (changeRestitution.test(prompt)) {
      const coefficient = restitutionValue(prompt);
      if (coefficient === undefined) throw new Error('Specify the coefficient of restitution.');
      edits.restitution = coefficient;
      edits.reply = 'Set the coefficient of restitution to ' + coefficient + '.';
    } else edits.reply = 'Inspect the current model in Physics.';
    return edits;
  }
  const build = /\b(build|create|make|add)\b/.test(prompt);
  // A measurement may name a material, joint or color without requesting a change.
  if (
    query &&
    !attached &&
    !/\b(set|assign|apply|add|make|move|build|create|import|link|unlink|remove|clear)\b/.test(
      prompt,
    )
  )
    return edits;
  const height = Number(prompt.match(/\d+(?:\.\d+)?/)?.[0]);
  let index = parts.length;
  while (
    parts.some(
      (p) =>
        p.id === 'demo-' + index ||
        p.id === 'demo-' + index + '-bore' ||
        p.id === 'demo-' + index + '-pad',
    )
  )
    index++;
  const id = 'demo-' + index;
  const move = prompt.match(/move assembly ([-+]?\d+(?:\.\d+)?)\s*(?:mm\s*)?([xyz])/);
  if (/^(remove|delete|clear)\b/.test(prompt)) {
    if (!part || attached) throw new Error('Select a saved part.');
    const target = prompt
      .replace(/^(remove|delete|clear)\s*(?:(?:the|this|selected)\s+)*/, '')
      .replace(/[.!]$/, '');
    const field = /^(joint|hinge|spring|slider|motor)$/.test(target) ? 'joint' : target;
    if (
      field === 'joint' ||
      field === 'load' ||
      field === 'elasticity' ||
      field === 'link' ||
      field === 'operation' ||
      field === 'assembly' ||
      field === 'material'
    ) {
      edits.upsert = [{ id: part.id, clear: [field] }];
      edits.reply = 'Cleared ' + field + ' on ' + part.name + '.';
    } else if (/^(part|it)?$/.test(target) && !prompt.startsWith('clear')) {
      edits.remove = [part.id];
      edits.reply = 'Removed ' + part.name + '.';
    } else throw new Error('Specify the selected part or the property to clear.');
    return edits;
  }
  if (example === 'Bounce test' || example === 'Drop test') {
    edits.upsert = dropParts(id);
    edits.actions = { simulateAt: 0.1, ...actions, analyze: true };
    const coefficient = restitutionValue(prompt) ?? (example === 'Bounce test' ? 0.6 : undefined);
    if (coefficient !== undefined) edits.restitution = coefficient;
    const active = coefficient ?? scene.restitution;
    edits.reply =
      'The steel cube drops under scene gravity and a 10 N downward force. ' +
      (active === undefined
        ? 'Scan motion to find its first contact with the pad. Contact does not stop the simulation.'
        : 'Inspect the impulse on the pad with restitution ' + active + '.');
  } else if (example === 'Cantilever') {
    edits.upsert = [cantilever(id)];
    edits.actions = { ...actions, analyze: true };
    edits.reply =
      'A 200 × 20 × 10 mm aluminum bar with its left end fixed carries a 10 N downward tip load. Inspect bending with a 69 GPa modulus.';
  } else if (move && part?.assembly) {
    const delta: Vector3 = [0, 0, 0];
    delta['xyz'.indexOf(move[2]!)] = Number(move[1]);
    edits.moves = [{ assembly: part.assembly, delta }];
    edits.reply = 'Moved ' + part.assembly + ' together.';
  } else if (prompt.includes('bracket') && (build || !parts.length)) {
    edits.upsert = bracket(id, material ?? 'aluminum', motion);
    edits.reply =
      'Extruded bracket with a through-hole. The bore width follows one quarter of the plate width.';
  } else if (
    (/table|desk/.test(prompt) && (build || (!query && !part))) ||
    (parts.some((p) => p.id === 'table-top') && /tall|height/.test(prompt))
  ) {
    const mm = height || 750;
    edits.upsert = table(mm).map((p) => ({ ...p, material: material ?? p.material }));
    edits.reply = 'Table with four legs, ' + mm + ' mm high.';
  } else {
    const shape = /extrud|extrusion|wedge/.test(prompt)
      ? 'extrusion'
      : (['box', 'cylinder', 'sphere'] as const).find((s) => prompt.includes(s));
    const adding =
      shape && !attached && (build || !part || (!query && !/subtract|intersect/.test(prompt)));
    const added = adding && shape ? modelPart(id, shape, index) : undefined;
    const target = added ?? part;
    if (target) {
      const patch: Patch = added ?? { id: target.id };
      if (material) patch.material = material;
      if (/\bred\b/.test(prompt)) patch.color = '#dc5541';
      if (/\bblue\b/.test(prompt)) patch.color = '#4098da';
      if (/\bgreen\b/.test(prompt)) patch.color = '#54b07b';
      if (height && /width|wider|tall|height/.test(prompt)) {
        patch.size = [...target.size];
        patch.size[/width|wider/.test(prompt) ? 0 : 1] = height;
      }
      if (motion && (!query || build)) patch.joint = joint(motion, target.size[0]);
      if (/unlink/.test(prompt)) patch.clear = ['link'];
      else if (/\blink\b/.test(prompt))
        patch.link = {
          source: secondSolid(parts, target).id,
          axis: 'X',
          ratio: prompt.includes('half') ? 0.5 : 1,
        };
      if (/release tool/.test(prompt)) patch.clear = ['operation'];
      else if (/intersect|subtract/.test(prompt))
        patch.operation = {
          kind: prompt.includes('intersect') ? 'intersect' : 'subtract',
          tool: secondSolid(parts, target).id,
        };
      if (Object.keys(patch).length > 1) edits.upsert.push(patch);
      if (attached || edits.upsert.length)
        edits.reply = (added || attached ? 'Added ' : 'Updated ') + target.name + '.';
    }
    if (!attached && !edits.upsert.length && !query) throw new Error('Unknown example.');
  }
  return edits;
}

function secondSolid(parts: ModelPart[], selected: ModelPart) {
  const other = parts.find(
    (p) => p.id !== selected.id && !parts.some((base) => base.operation?.tool === p.id),
  );
  if (!other) throw new Error('Choose a second solid.');
  return other;
}
