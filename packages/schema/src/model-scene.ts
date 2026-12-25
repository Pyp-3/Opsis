import { z } from 'zod';

/** Page-local solids. All lengths in mm, rotations in degrees about X, Y, then Z. */
export const MAX_MODEL_PARTS = 64;
const coordinate = z.number().finite().min(-100_000).max(100_000);
const length = coordinate.min(0.01);
const vector = (value: z.ZodNumber) => z.tuple([value, value, value]);
export const PartIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
export const ModelPartSchema = z
  .object({
    id: PartIdSchema,
    name: z.string().trim().min(1).max(64),
    shape: z.enum(['box', 'cylinder', 'sphere']),
    size: vector(length),
    position: vector(coordinate),
    rotation: vector(coordinate),
    color: z.string().regex(/^#[0-9a-f]{6}$/i),
  })
  .strict();
export type ModelPart = z.infer<typeof ModelPartSchema>;
export type Vector3 = ModelPart['position'];
export const ModelSceneSchema = z
  .object({
    version: z.literal(1),
    parts: z.array(ModelPartSchema).max(MAX_MODEL_PARTS),
  })
  .strict()
  .superRefine(({ parts }, ctx) => {
    if (new Set(parts.map((p) => p.id)).size !== parts.length)
      ctx.addIssue({ code: 'custom', message: 'Model parts must have unique IDs.' });
  });
export type ModelScene = z.infer<typeof ModelSceneSchema>;

export function modelPart(id: string, shape: ModelPart['shape'], index: number): ModelPart {
  return {
    id,
    shape,
    name: `${shape[0]!.toUpperCase()}${shape.slice(1)} ${index + 1}`,
    size: [100, 100, 100],
    position: [(index % 5) * 125, 50, Math.floor(index / 5) * 125],
    rotation: [0, 0, 0],
    color: ['#62b4c8', '#e8aa64', '#70b493', '#b493d8'][index % 4]!,
  };
}

export function setModelPart(scene: ModelScene, part: ModelPart) {
  const parts = scene.parts.some((p) => p.id === part.id)
    ? scene.parts.map((p) => (p.id === part.id ? part : p))
    : [...scene.parts, part];
  return ModelSceneSchema.parse({ ...scene, parts });
}
