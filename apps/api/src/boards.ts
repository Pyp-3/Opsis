import { UnsupportedCodexVersion } from './harness/version.js';
import { checkAgent } from './boards/check-agent.js';
import type { FastifyInstance } from 'fastify';
import { localBoardClient, type BoardClientFactory } from './boards/client.js';
import { generateBoard } from './boards/generate.js';
import { illustrateBoard } from './boards/illustrate.js';
import { FULL_ACCESS_OFF, respond } from './boards/transport.js';
import { prepareAttachments } from './attachments.js';
import { agentDeadlineMs } from '@opsis/schema';

export { localBoardClient, type BoardClient, type BoardClientFactory } from './boards/client.js';

export function registerBoardRoutes(
  app: FastifyInstance,
  factory: BoardClientFactory = localBoardClient,
  /** Whether accounts may run agents with full access here (see `InstanceInfo`). */
  { fullAccess = true }: { fullAccess?: boolean } = {},
) {
  // Where the operator has not allowed it, no route may start an agent with full access.
  if (!fullAccess) {
    const restricted = factory;
    factory = (agent, settings, ...rest) =>
      settings?.access === 'full'
        ? Promise.reject(new Error(FULL_ACCESS_OFF))
        : restricted(agent, settings, ...rest);
  }
  let agentCache: { expires: number; value: unknown } | undefined;
  let pendingAgents: Promise<unknown> | undefined;
  app.get('/v1/agents', async () => {
    if (agentCache && agentCache.expires > Date.now()) return agentCache.value;
    if (pendingAgents) return pendingAgents;
    pendingAgents = (async () => {
      const agents = await Promise.all(
        (['claude', 'codex'] as const).map(async (id) => {
          try {
            await factory(id);
            return { id, available: true, detail: 'CLI ready · account access unverified' };
          } catch (error) {
            return {
              id,
              available: false,
              detail:
                error instanceof UnsupportedCodexVersion
                  ? error.detail
                  : `Unavailable · check ${id} installation and version`,
            };
          }
        }),
      );
      const value = [
        ...agents,
        ...(['kimi', 'grok', 'antigravity'] as const).map((id) => ({
          id,
          available: true,
          detail: 'API · configure this instance’s key in Settings',
        })),
        { id: 'demo', available: true, detail: 'Built-in examples · no agent calls' },
      ];
      agentCache = { value, expires: Date.now() + 30_000 };
      return value;
    })();
    try {
      return await pendingAgents;
    } finally {
      pendingAgents = undefined;
    }
  });

  app.post('/v1/boards/check-agent', { bodyLimit: 8192 }, async (request, reply) => {
    const result = await checkAgent(request.body, factory);
    return reply.code(result.status).send(result.body);
  });

  app.post('/v1/boards/generate', { bodyLimit: 40_000_000 }, (request, reply) =>
    respond(
      request,
      reply,
      (context) =>
        generateBoard(
          request.body,
          factory,
          { ...context, fullAccess, ...(request.user ? { account: request.user.id } : {}) },
          prepareAttachments,
        ),
      agentDeadlineMs(
        (request.body as { settings?: { access?: string; effort?: string } } | null)?.settings,
      ),
    ),
  );
  app.post('/v1/boards/illustrate', { bodyLimit: 4_000_000 }, (request, reply) =>
    respond(
      request,
      reply,
      (context) => illustrateBoard(request.body, factory, context),
      agentDeadlineMs(
        (request.body as { settings?: { access?: string; effort?: string } } | null)?.settings,
      ),
    ),
  );
}
