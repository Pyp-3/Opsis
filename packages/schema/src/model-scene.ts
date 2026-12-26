import { impactLayout } from './impact-layout';
import { TownSchema } from './town';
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
export const MAX_MESH_FACES = 1024;
const index = z.number().int().nonnegative();
const MeshSchema = z
  .object({
    vertices: z
      .array(vector(z.number().finite().min(-1).max(1)))
      .min(4)
      .max(MAX_MESH_FACES),
    faces: z.array(vector(index)).min(4).max(MAX_MESH_FACES),
  })
  .strict()
  .refine(({ vertices, faces }) => {
    const edges = new Set<number>();
    let volume = 0;
    for (const [a, b, c] of faces) {
      const u = vertices[a],
        v = vertices[b],
        w = vertices[c];
      if (!u || !v || !w || a === b || b === c || c === a) return false;
      for (const edge of [
        a * vertices.length + b,
        b * vertices.length + c,
        c * vertices.length + a,
      ]) {
        if (edges.has(edge)) return false;
        edges.add(edge);
      }
      const [x, y, z] = u;
      const nx = (v[1] - y) * (w[2] - z) - (v[2] - z) * (w[1] - y);
      const ny = (v[2] - z) * (w[0] - x) - (v[0] - x) * (w[2] - z);
      const nz = (v[0] - x) * (w[1] - y) - (v[1] - y) * (w[0] - x);
      if (Math.hypot(nx, ny, nz) < 1e-12) return false;
      volume += x * nx + y * ny + z * nz;
    }
    return (
      volume > 0 &&
      [...edges].every((e) =>
        edges.has((e % vertices.length) * vertices.length + Math.floor(e / vertices.length)),
      )
    );
  }, 'The mesh needs closed, consistently outward faces.');
export const EARTH_GRAVITY = 9.80665;
export const GravitySchema = z.number().finite().min(0).max(1000);
export const RestitutionSchema = z.number().finite().min(0).max(1);
const axis = z.enum(['X', 'Y', 'Z']);
export const ModelPartSchema = z
  .object({
    id: PartIdSchema,
    name: z.string().trim().min(1).max(64),
    shape: z.enum(['box', 'cylinder', 'sphere', 'extrusion', 'mesh']),
    joint: z
      .object({
        kind: z.enum(['hinge', 'slider', 'motor', 'spring']),
        axis,
        pivot: vector(coordinate),
        travel: coordinate,
        responsive: z.boolean().optional(),
        period: z.number().finite().min(0.2).max(60),
      })
      .strict()
      .optional(),
    elasticity: z
      .object({
        axis,
        fixed: z.enum(['negative', 'positive']),
        modulus: z.number().finite().min(0.000001).max(10000),
      })
      .strict()
      .optional(),
    load: z
      .object({
        force: vector(z.number().finite().min(-1e6).max(1e6)),
        offset: vector(coordinate),
      })
      .strict()
      .optional(),
    mesh: MeshSchema.optional(),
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
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  })
  .strict();
export type ModelPart = z.infer<typeof ModelPartSchema>;
export type Vector3 = ModelPart['position'];
export const ModelSceneSchema = z
  .object({
    version: z.literal(1),
    town: TownSchema.optional(),
    gravity: GravitySchema.optional(),
    restitution: RestitutionSchema.optional(),
    wireframe: z.boolean().optional(),
    parts: z.array(ModelPartSchema).max(MAX_MODEL_PARTS),
  })
  .strict()
  .superRefine(({ parts, restitution }, ctx) => {
    if (restitution !== undefined) {
      const layout = impactConstraints(parts);
      if ('error' in layout) ctx.addIssue({ code: 'custom', message: layout.error });
    }
    if (parts.reduce((count, p) => count + (p.mesh?.faces.length ?? 0), 0) > MAX_MESH_FACES)
      ctx.addIssue({ code: 'custom', message: 'The scene exceeds the imported triangle limit.' });
    const tools = new Set<string>();
    for (const part of parts) {
      if ((part.shape === 'mesh') !== !!part.mesh)
        ctx.addIssue({
          code: 'custom',
          message: 'Only a mesh part can contain imported triangles.',
        });
      if ((part.shape === 'extrusion') !== !!part.profile)
        ctx.addIssue({ code: 'custom', message: 'Only extrusions require a profile.' });
      if (
        part.joint?.responsive &&
        (!part.material || !['slider', 'spring'].includes(part.joint.kind))
      )
        ctx.addIssue({
          code: 'custom',
          message: 'Load response requires a material and a slider or spring.',
        });
      if (
        part.elasticity &&
        (part.shape !== 'box' ||
          part.joint ||
          part.operation ||
          !part.material ||
          part.rotation.some((angle) => angle !== 0))
      )
        ctx.addIssue({
          code: 'custom',
          message: 'Elasticity requires a fixed, unrotated solid box with a material.',
        });
      if (part.operation) {
        const tool = parts.find((p) => p.id === part.operation?.tool);
        if (tool?.elasticity)
          ctx.addIssue({
            code: 'custom',
            message: 'An elastic support cannot serve as a hidden cutting tool.',
          });
        if (tool?.load)
          ctx.addIssue({
            code: 'custom',
            message: 'Remove the load before using a part as a hidden cutting tool.',
          });
        if (
          !tool ||
          part.mesh ||
          tool.mesh ||
          tool === part ||
          tool.joint ||
          tool.operation ||
          tools.has(tool.id)
        )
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
export function hasModel(scene: ModelScene | undefined) {
  return !!(scene?.parts.length || scene?.town);
}

export function modelPart(
  id: string,
  shape: Exclude<ModelPart['shape'], 'mesh'>,
  index: number,
): ModelPart {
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

export function impactConstraints(parts: ModelPart[]) {
  return impactLayout(parts, resolvedSize);
}
