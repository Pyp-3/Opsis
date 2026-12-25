import { z } from 'zod';

/** Page-local solids. All lengths in mm, rotations in degrees about X, Y, then Z. */
export const MAX_MODEL_PARTS = 64;
// Nominal densities in kg/m³ for design estimates.
export const MODEL_DENSITIES = { aluminum: 2700, steel: 7850, pine: 500, PLA: 1240, glass: 2500 };
const coordinate = z.number().finite().min(-100_000).max(100_000);
const length = coordinate.min(0.01);
const vector = (value: z.ZodNumber) => z.tuple([value, value, value]);
export const PartIdSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/);
// Every other vertex must be strictly left of each edge. This excludes
// self-intersections, repeated vertices and zero-area faces before triangulation.
export const ProfileSchema = z
  .array(z.tuple([coordinate, coordinate]))
  .min(3)
  .max(32)
  .refine(
    (points) =>
      points.every(([x, y], i) => {
        const j = (i + 1) % points.length;
        const [u, v] = points[j]!;
        return points.every(
          ([a, b], k) => k === i || k === j || (u - x) * (b - y) - (v - y) * (a - x) > 1e-7,
        );
      }),
    'Use 3–32 convex corners in counterclockwise order.',
  );
const axis = z.enum(['X', 'Y', 'Z']);
export const ModelPartSchema = z
  .object({
    id: PartIdSchema,
    name: z.string().trim().min(1).max(64),
    shape: z.enum(['box', 'cylinder', 'sphere', 'extrusion']),
    joint: z
      .object({
        kind: z.enum(['hinge', 'slider', 'motor', 'spring']),
        axis,
        pivot: vector(coordinate),
        travel: coordinate,
        period: z.number().finite().min(0.2).max(60),
      })
      .strict()
      .optional(),
    profile: ProfileSchema.optional(),
    operation: z
      .object({ kind: z.enum(['subtract', 'intersect']), tool: PartIdSchema })
      .strict()
      .optional(),
    link: z
      .object({ source: PartIdSchema, axis, ratio: z.number().finite().min(0.001).max(1000) })
      .strict()
      .optional(),
    size: vector(length),
    position: vector(coordinate),
    rotation: vector(coordinate),
    assembly: z.string().trim().min(1).max(48).optional(),
    material: z.enum(['aluminum', 'steel', 'pine', 'PLA', 'glass']).optional(),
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
    const tools = new Set<string>();
    for (const part of parts) {
      if ((part.shape === 'extrusion') !== !!part.profile)
        ctx.addIssue({ code: 'custom', message: 'Only extrusions require a profile.' });
      if (part.operation) {
        const tool = parts.find((p) => p.id === part.operation?.tool);
        if (!tool || tool === part || tool.joint || tool.operation || tools.has(tool.id))
          ctx.addIssue({ code: 'custom', message: 'Choose a distinct, unused tool for each cut.' });
        tools.add(part.operation.tool);
      }
      if (part.link) {
        const source = parts.find((p) => p.id === part.link?.source);
        if (
          !source ||
          source.link ||
          !length.safeParse(resolvedSize(part, parts)['XYZ'.indexOf(part.link.axis)]).success
        )
          ctx.addIssue({
            code: 'custom',
            message: 'Link to an independent part within the dimension limits.',
          });
      }
    }
    if (new Set(parts.map((p) => p.id)).size !== parts.length)
      ctx.addIssue({ code: 'custom', message: 'Model parts must have unique IDs.' });
  });
export type ModelScene = z.infer<typeof ModelSceneSchema>;

export function modelPart(id: string, shape: ModelPart['shape'], index: number): ModelPart {
  return {
    id,
    shape,
    ...(shape === 'extrusion'
      ? {
          profile: [
            [0, 0],
            [100, 0],
            [50, 100],
          ] as [number, number][],
        }
      : {}),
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

export function translateAssembly(scene: ModelScene, assembly: string, delta: Vector3): ModelScene {
  return {
    ...scene,
    parts: scene.parts.map((part) => {
      if (part.assembly !== assembly) return part;
      const [x, y, z] = part.position;
      return { ...part, position: [x + delta[0], y + delta[1], z + delta[2]] };
    }),
  };
}

export function resolvedSize(part: ModelPart, parts: ModelPart[]): Vector3 {
  const link = part.link;
  const source = link && parts.find((p) => p.id === link.source);
  if (!link || !source) return part.size;
  const result: Vector3 = [...part.size];
  const i = 'XYZ'.indexOf(link.axis);
  result[i] = source.size[i]! * link.ratio;
  return result;
}

/** Releasing a driver retains its last evaluated dimension and restores any cut base. */
export function removeModelPart(scene: ModelScene, id: string): ModelScene {
  return {
    ...scene,
    parts: scene.parts
      .filter((p) => p.id !== id)
      .map((part) => {
        const next = { ...part };
        if (part.link?.source === id) {
          next.size = resolvedSize(part, scene.parts);
          delete next.link;
        }
        if (part.operation?.tool === id) delete next.operation;
        return next;
      }),
  };
}
