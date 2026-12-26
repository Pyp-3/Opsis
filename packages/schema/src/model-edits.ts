import { DEFAULT_TOWN, TOWN_SECONDS, TownSchema, type Town } from './town';
import { z } from 'zod';
import {
  MAX_MODEL_PARTS,
  GravitySchema,
  RestitutionSchema,
  ModelPartSchema,
  ModelSceneSchema,
  PartIdSchema,
  removeModelPart,
  resolvedSize,
  translateAssembly,
  type ModelPart,
  type ModelScene,
} from './model-scene';

const assemblyName = ModelPartSchema.shape.assembly.unwrap();
export const MODEL_EXPORTS = ['stl', 'dxf', 'glb', 'csv'] as const;
export type ModelExport = (typeof MODEL_EXPORTS)[number];

// A request for local work, never executable instructions or a file location.
const actions = z
  .object({
    analyze: z.boolean().optional(),
    inspect: z
      .object({
        part: PartIdSchema.optional(),
        distanceTo: PartIdSchema.optional(),
        assembly: assemblyName.optional(),
      })
      .strict()
      .optional(),
    exports: z.array(z.enum(MODEL_EXPORTS)).min(1).max(MODEL_EXPORTS.length).optional(),
    simulateAt: z.number().finite().min(0).max(300).optional(),
    explode: z.number().int().min(0).max(100).optional(),
  })
  .strict();
const reply = z.string().trim().min(1).max(500);
const patch = ModelPartSchema.omit({ mesh: true })
  .partial()
  .extend({
    id: PartIdSchema,
    clear: z
      .array(
        z.enum([
          'assembly',
          'material',
          'operation',
          'profile',
          'joint',
          'link',
          'load',
          'elasticity',
        ]),
      )
      .max(8)
      .optional(),
  });

export const ModelEditsSchema = z
  .object({
    reply,
    gravity: GravitySchema.optional(),
    restitution: RestitutionSchema.optional(),
    disableImpacts: z.boolean().optional(),
    town: TownSchema.partial().optional(),
    removeTown: z.boolean().optional(),
    wireframe: z.boolean().optional(),
    remove: z.array(PartIdSchema).max(MAX_MODEL_PARTS),
    upsert: z.array(patch).max(MAX_MODEL_PARTS),
    moves: z
      .array(z.object({ assembly: assemblyName, delta: ModelPartSchema.shape.position }).strict())
      .max(MAX_MODEL_PARTS)
      .optional(),
    actions: actions.optional(),
  })
  .strict();
export type ModelEdits = z.infer<typeof ModelEditsSchema>;

/** Boolean operands shape a result but have no independent presence on the canvas. */
export function visibleModelParts(parts: ModelPart[]) {
  const tools = new Set(parts.map((part) => part.operation?.tool));
  return parts.filter((part) => !tools.has(part.id));
}

export function simulationDuration(parts: ModelPart[], town?: Town) {
  return Math.max(
    town?.vehicles || town?.packets ? TOWN_SECONDS : 0,
    ...parts.map(({ joint }) => (joint ? joint.period * (joint.kind === 'spring' ? 5 : 1) : 0)),
  );
}

export const ModelProposalSchema = z
  .object({
    scene: ModelSceneSchema,
    reply,
    actions: actions.optional(),
  })
  .strict()
  .superRefine(({ scene, actions }, ctx) => {
    if (!actions) return;
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    const solids = visibleModelParts(scene.parts);
    if (!solids.length && (!scene.town || actions.inspect || actions.exports || actions.analyze))
      issue('Choose a nonempty model for local actions.');
    if (actions.explode !== undefined && solids.length < 2)
      issue('Explode requires two visible solids.');
    if (actions.exports && new Set(actions.exports).size !== actions.exports.length)
      issue('Request each export format only once.');
    if (actions.simulateAt !== undefined) {
      const duration = simulationDuration(solids, scene.town);
      if (!duration || actions.simulateAt > duration)
        issue(
          duration
            ? 'Choose a simulation time from 0 to ' + duration + ' seconds.'
            : 'Add a joint to simulate motion.',
        );
    }
    if (actions.inspect) {
      const { part, distanceTo, assembly } = actions.inspect;
      if (assembly && (part || !solids.some((p) => p.assembly === assembly)))
        issue('Inspect an existing assembly or individual parts separately.');
      if (distanceTo && (!part || distanceTo === part))
        issue('Choose two distinct parts for a center distance.');
      for (const id of [part, distanceTo])
        if (id && !solids.some((p) => p.id === id))
          issue('Inspect visible parts by ID, excluding hidden tools.');
    }
  });
export type ModelProposal = z.infer<typeof ModelProposalSchema>;

/** Resolve references only after the entire batch, so new parts can point forward.
 * No agent field can supply or replace the triangles in a local import. */
export function proposeModel(base: ModelScene, input: unknown): ModelProposal {
  const {
    remove,
    upsert,
    moves,
    reply,
    actions,
    gravity,
    restitution,
    disableImpacts,
    wireframe,
    town,
    removeTown,
  } = ModelEditsSchema.parse(input);
  let scene = base;
  for (const id of remove) {
    if (!scene.parts.some((p) => p.id === id))
      throw new Error('Remove an existing part only once.');
    scene = removeModelPart(scene, id);
  }
  const parts = new Map(scene.parts.map((p) => [p.id, p]));
  const changed = new Set(remove);
  for (const { clear, ...edit } of upsert) {
    if (changed.has(edit.id)) throw new Error('Part edited twice.');
    changed.add(edit.id);
    const prior = parts.get(edit.id);
    const next = { ...prior, ...edit };
    for (const key of clear ?? []) {
      if (edit[key] !== undefined) throw new Error('Cannot set and clear the same property.');
      delete next[key];
    }
    // Unlinking should freeze the evaluated dimension just as in the inspector.
    if (prior?.link && (edit.link || clear?.includes('link')) && !edit.size)
      next.size = resolvedSize(prior, scene.parts);
    parts.set(edit.id, ModelPartSchema.parse(next));
  }
  scene = { ...scene, parts: [...parts.values()], ...(wireframe !== undefined && { wireframe }) };
  if (gravity !== undefined) scene.gravity = gravity;
  if (disableImpacts && restitution !== undefined)
    throw new Error('Set restitution or disable impacts in one edit.');
  if (disableImpacts) delete scene.restitution;
  if (restitution !== undefined) scene.restitution = restitution;
  if (removeTown) {
    if (!scene.town || town)
      throw new Error('Choose an existing town to remove without editing it.');
    delete scene.town;
  } else if (town) {
    scene.town = TownSchema.parse({ ...(scene.town ?? DEFAULT_TOWN), ...town });
    scene.wireframe ??= true;
  }
  const moved = new Set<string>();
  for (const { assembly, delta } of moves ?? []) {
    if (moved.has(assembly) || !scene.parts.some((p) => p.assembly === assembly))
      throw new Error('Move each existing assembly at most once.');
    moved.add(assembly);
    scene = translateAssembly(scene, assembly, delta);
  }
  return ModelProposalSchema.parse({ scene, reply, ...(actions && { actions }) });
}
