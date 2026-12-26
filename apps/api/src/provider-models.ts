import type { FastifyInstance } from 'fastify';
import {
  ProviderModelRequestSchema,
  type ProviderModelRequest,
  type ProviderCatalogue,
} from '@opsis/schema';
import { discoverModels, catalogueProblem } from './providers/catalogue';
import { providerHttp } from './providers/http';
import { SpawnProcessRunner } from './harness/runner';
import { runMetadataCheck } from './harness/metadata';
import type { ProviderKeys } from './provider-keys';

export type ModelDiscovery = (query: ProviderModelRequest) => Promise<ProviderCatalogue>;

export function localModelDiscovery(
  keys: ProviderKeys,
  runner = new SpawnProcessRunner(),
  env: NodeJS.ProcessEnv = process.env,
): ModelDiscovery {
  return async (query) => {
    if (env.OPSIS_LIMIT_CHECKS === 'off') return catalogueProblem('off');
    return discoverModels(
      query,
      (check) => runMetadataCheck(query.provider, check, runner, env),
      query.connection === 'api' ? keys.get(query.provider) : undefined,
      (request) => providerHttp(request, AbortSignal.timeout(15000)),
    );
  };
}

export function registerProviderModels(app: FastifyInstance, discover: ModelDiscovery) {
  // The key space is bounded by ProviderModelRequestSchema. Share in-flight
  // checks between tabs and members because these are the host's connections.
  const cache = new Map<string, { until: number; result: Promise<ProviderCatalogue> }>();
  app.post('/v1/providers/models', { bodyLimit: 1024 }, async (request, reply) => {
    if (!request.user || request.viaAgent || request.user.role === 'guest')
      return reply.code(401).send({ message: 'Sign in to see provider models.' });
    const parsed = ProviderModelRequestSchema.safeParse(request.body);
    if (!parsed.success)
      return reply.code(400).send({ message: 'Choose a supported provider and connection.' });
    const key = parsed.data.provider + ':' + parsed.data.connection;
    const saved = cache.get(key);
    if (saved && Date.now() < saved.until) return saved.result;
    const result = discover(parsed.data).catch(() => catalogueProblem('unavailable'));
    cache.set(key, { until: Date.now() + 60_000, result });
    return result;
  });
}
