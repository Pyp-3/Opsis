import { expect, it, vi } from 'vitest';
import { modelPart } from '@opsis/schema';
import { buildApp } from './app.js';
import { signIn } from './test-session.js';
import type { LLMRequest } from './harness/types.js';
import { HarnessError } from './harness/errors.js';

async function run(complete: (request: LLMRequest) => Promise<string>) {
  const app = buildApp({
    databasePath: ':memory:',
    boardClientFactory: async () => ({ model: 'fake', complete }),
  });
  try {
    await signIn(app);
    return await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        prompt: 'Add a sphere',
        agent: 'claude',
        modelEdit: { scene: { version: 1, parts: [modelPart('base', 'box', 0)] } },
      },
    });
  } finally {
    await app.close();
  }
}
it('repairs one invalid model edit without losing existing parts', async () => {
  const complete = vi
    .fn()
    .mockResolvedValueOnce('bad')
    .mockResolvedValueOnce(
      JSON.stringify({ reply: 'Added', remove: [], upsert: [modelPart('ball', 'sphere', 1)] }),
    );
  const response = await run(complete);
  expect(response.statusCode).toBe(200);
  expect(response.json().scene.parts.map((p: { id: string }) => p.id)).toEqual(['base', 'ball']);
  expect(complete).toHaveBeenCalledTimes(2);
  expect(complete.mock.calls[1]?.[0].promptId).toBe('model/v1');
});
it('rejects invalid geometry after the repair and never retries a process failure', async () => {
  const bad = vi.fn(async () =>
    JSON.stringify({
      reply: 'Added',
      remove: [],
      upsert: [{ ...modelPart('ball', 'sphere', 1), size: [1, -5, 1] }],
    }),
  );
  expect((await run(bad)).statusCode).toBe(502);
  expect(bad).toHaveBeenCalledTimes(2);
  const stopped = vi.fn(async () => {
    throw new HarnessError('harness_timeout');
  });
  expect((await run(stopped)).statusCode).toBeGreaterThanOrEqual(400);
  expect(stopped).toHaveBeenCalledTimes(1);
});
