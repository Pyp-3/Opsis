import { z } from 'zod';
import { BoardModelSettingsSchema, ProviderAgentSchema } from './model-settings';

/** Metadata belongs to a host connection, never to a board or its agent session. */
export const ProviderModelRequestSchema = z
  .object({
    provider: ProviderAgentSchema,
    connection: z.enum(['api', 'cli']),
  })
  .strict()
  .refine((q) => q.connection === 'cli' || (q.provider !== 'claude' && q.provider !== 'codex'));
export type ProviderModelRequest = z.infer<typeof ProviderModelRequestSchema>;

const tokens = z.number().int().positive().max(1_000_000_000).optional();
export const ProviderModelSchema = z
  .object({
    id: BoardModelSettingsSchema.shape.model.refine((id) => !['default', 'custom'].includes(id)),
    label: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[A-Za-z0-9 ._:/+()[\]·–-]+$/u),
    efforts: z.array(BoardModelSettingsSchema.shape.effort).max(5).optional(),
    contextTokens: tokens,
    outputTokens: tokens,
  })
  .strict();
export type ProviderModel = z.infer<typeof ProviderModelSchema>;
export const ProviderCatalogueSchema = z
  .object({
    models: z.array(ProviderModelSchema).max(250),
    plan: z
      .string()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9 _+.-]{0,39}$/)
      .nullable(),
    checkedAt: z.string().datetime(),
    partial: z.boolean(),
    problem: z.enum(['off', 'missing', 'login', 'unsupported', 'unavailable']).nullable(),
  })
  .strict();
export type ProviderCatalogue = z.infer<typeof ProviderCatalogueSchema>;
