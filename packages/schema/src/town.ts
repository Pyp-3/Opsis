import { z } from 'zod';

/** One repeatable street grid per scene. Geometry and simulation frames are derived locally. */
export const TownSchema = z
  .object({
    columns: z.number().int().min(1).max(64),
    rows: z.number().int().min(1).max(64),
    seed: z.number().int().min(0).max(999999),
    levels: z.number().int().min(1).max(40),
    vehicles: z.number().int().min(0).max(256),
    packets: z.number().int().min(0).max(16),
    capacity: z.number().int().min(1).max(8),
    crossings: z.enum(['open', 'bridge', 'closed']),
  })
  .strict();
export type Town = z.infer<typeof TownSchema>;
export const DEFAULT_TOWN: Town = {
  columns: 10,
  rows: 8,
  seed: 42,
  levels: 9,
  vehicles: 0,
  packets: 0,
  capacity: 2,
  crossings: 'open',
};
export const TOWN_SECONDS = 24;
