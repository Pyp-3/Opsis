import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { it, expect, vi } from 'vitest';
import { buildApp } from './app';
import { signIn } from './test-session';
import { catalogueProblem, discoverModels } from './providers/catalogue';
import { localModelDiscovery } from './provider-models';
import { ProviderKeys } from './provider-keys';
import type { ProcessRunRequest } from './harness/types';

const account = JSON.stringify({
  id: 4,
  result: { account: { email: 'private@example.org', planType: 'plus' } },
});
const listed = JSON.stringify({
  id: 3,
  result: {
    data: [
      {
        model: 'dynamic-a',
        displayName: 'Provider A',
        supportedReasoningEfforts: [
          { reasoningEffort: 'low' },
          { reasoningEffort: 'max' },
          { reasoningEffort: 'other' },
        ],
      },
      {
        id: 'dynamic-a',
        displayName: 'Provider A',
        supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'max' }],
      },
      { id: 'hidden', hidden: true },
      { id: 'bad model' },
    ],
  },
});
const initialized = JSON.stringify({
  type: 'control_response',
  response: {
    subtype: 'success',
    request_id: 'opsis-models',
    response: {
      account: { subscriptionType: 'Max', email: 'private@example.org' },
      models: [
        {
          value: 'claude-next',
          displayName: 'Claude Next',
          supportedEffortLevels: ['medium', 'high'],
        },
        { value: 'default', displayName: 'Default' },
      ],
    },
  },
});

it.each(['claude', 'codex'] as const)(
  'checks %s metadata with no user turn or account identity in the response',
  async (provider) => {
    const directory = await mkdtemp(join(tmpdir(), 'opsis-model-list-'));
    try {
      const path = join(directory, provider);
      await writeFile(path, 'fake', { mode: 0o700 });
      const run = vi.fn(async (req: ProcessRunRequest) => {
        if (req.args[0] === '--version')
          return {
            exitCode: 0,
            stdout: provider === 'codex' ? 'codex-cli 0.162.0' : '2.1.290 (Claude Code)',
          };
        if (provider === 'codex') {
          expect(
            req.stdin
              .trim()
              .split('\n')
              .map((m) => JSON.parse(m).method),
          ).toEqual(['initialize', 'initialized', 'model/list', 'account/read']);
          expect(req.untilLine?.(account)).toBe(false);
          expect(req.untilLine?.(listed)).toBe(true);
          return { exitCode: 0, stdout: account + '\n' + listed };
        }
        expect(JSON.parse(req.stdin)).toMatchObject({
          type: 'control_request',
          request: { subtype: 'initialize' },
        });
        expect(req.untilLine?.('{}')).toBe(false);
        expect(req.untilLine?.(initialized)).toBe(true);
        return { exitCode: 0, stdout: initialized };
      });
      const discover = localModelDiscovery(
        new ProviderKeys(':memory:', {}),
        { run },
        { ['OPSIS_' + provider.toUpperCase() + '_BIN']: path },
      );
      const report = await discover({ provider, connection: 'cli' });
      expect(run).toHaveBeenCalledTimes(2);
      expect(report.plan).toBe(provider === 'codex' ? 'plus' : 'Max');
      expect(report.models).toEqual(
        provider === 'codex'
          ? [{ id: 'dynamic-a', label: 'Provider A', efforts: ['low', 'max'] }]
          : [{ id: 'claude-next', label: 'Claude Next', efforts: ['medium', 'high'] }],
      );
      expect(JSON.stringify(report)).not.toContain('private');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
);

it('authorizes a bounded connection query and shares checks without changing the chosen agent', async () => {
  const discover = vi.fn(async () => ({
    ...catalogueProblem(null),
    models: [{ id: 'new-model', label: 'New model' }],
  }));
  const app = buildApp({ databasePath: ':memory:', speech: null, modelDiscovery: discover });
  const query = { provider: 'codex', connection: 'cli' };
  const post = (payload: object) =>
    app.inject({ method: 'POST', url: '/v1/providers/models', payload });
  try {
    expect((await post(query)).statusCode).toBe(401);
    await signIn(app);
    expect((await post({ ...query, executablePath: '/external' })).statusCode).toBe(400);
    expect((await post({ ...query, connection: 'api' })).statusCode).toBe(400);
    const replies = await Promise.all([post(query), post(query)]);
    for (const response of replies) expect(response.json().models[0].id).toBe('new-model');
    expect(discover).toHaveBeenCalledTimes(1);
  } finally {
    await app.close();
  }
});

it('stays offline with checks disabled, and never reports a key or raw failure', async () => {
  const run = vi.fn();
  const off = localModelDiscovery(
    new ProviderKeys(':memory:', {}),
    { run },
    { OPSIS_LIMIT_CHECKS: 'off' },
  );
  expect((await off({ provider: 'codex', connection: 'cli' })).problem).toBe('off');
  expect((await off({ provider: 'grok', connection: 'api' })).problem).toBe('off');
  expect(run).not.toHaveBeenCalled();
  const result = await discoverModels(
    { provider: 'grok', connection: 'api' },
    run,
    'fake-key',
    async () => {
      throw new Error('private provider error');
    },
  );
  expect(result.problem).toBe('unavailable');
  expect(JSON.stringify(result)).not.toMatch(/private|fake-key/);
});

it.each([
  ['kimi', '/v1/models', { data: [{ id: 'kimi-new', context_length: 128000 }] }, 'kimi-new'],
  ['grok', '/v1/language-models', { models: [{ id: 'grok-latest' }] }, 'grok-latest'],
  [
    'antigravity',
    '/v1beta/models?pageSize=250',
    {
      models: [
        {
          name: 'models/gemini-next',
          inputTokenLimit: 128000,
          outputTokenLimit: 4000,
          supportedGenerationMethods: ['generateContent'],
        },
        { name: 'models/gemini-embed', supportedGenerationMethods: ['embedContent'] },
      ],
    },
    'gemini-next',
  ],
] as const)('reads %s API catalogue metadata only', async (provider, path, data, id) => {
  const send = vi.fn(async () => data);
  const report = await discoverModels({ provider, connection: 'api' }, vi.fn(), 'fake-key', send);
  expect(send).toHaveBeenCalledWith({ provider, method: 'GET', path, key: 'fake-key' });
  expect(report.models.map((m) => m.id)).toEqual([id]);
  if (provider !== 'grok') expect(report.models[0]?.contextTokens).toBe(128000);
  expect(report.plan).toBeNull();
});

it('uses non-interactive model lists when available and leaves Kimi CLI settings private', async () => {
  for (const [provider, slug] of [
    ['antigravity', 'gemini-neon-high'],
    ['grok', 'grok-fast'],
  ] as const) {
    const run = vi.fn(async () => 'Available models\n' + slug + '      Label\nUnrelated log text');
    const result = await discoverModels({ provider, connection: 'cli' }, run, undefined, vi.fn());
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ args: ['models'], stdin: '' }));
    expect(result.models.map((m) => m.id)).toEqual([slug]);
  }
  const run = vi.fn();
  expect(
    (await discoverModels({ provider: 'kimi', connection: 'cli' }, run, undefined, vi.fn()))
      .problem,
  ).toBe('unsupported');
  expect(run).not.toHaveBeenCalled();
});
