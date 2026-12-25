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

it('instructs the provider about solid modelling and local actions and repairs a bad link', async () => {
  const complete = vi.fn(async (request: LLMRequest) => {
    const repaired = request.user.includes('Link to an independent part');
    return JSON.stringify({
      reply: 'Cut plate',
      remove: [],
      upsert: [
        {
          id: 'base',
          shape: 'extrusion',
          profile: [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ],
          material: 'aluminum',
          assembly: 'Mount',
          operation: { kind: 'subtract', tool: 'bit' },
          joint: { kind: 'motor', axis: 'Y', period: 4, travel: 360, pivot: [0, 0, 0] },
        },
        {
          ...modelPart('bit', 'cylinder', 1),
          position: [0, 50, 0],
          size: [25, 140, 25],
          assembly: 'Mount',
          link: { axis: 'X', source: repaired ? 'base' : 'missing', ratio: 0.25 },
        },
      ],
      moves: [{ assembly: 'Mount', delta: [5, 0, 0] }],
      actions: { inspect: { assembly: 'Mount' }, simulateAt: 1, exports: ['stl', 'csv'] },
    });
  });
  const response = await run(complete);
  expect(response.statusCode).toBe(200);
  expect(complete).toHaveBeenCalledTimes(2);
  const system = complete.mock.calls[0]![0].system;
  for (const rule of [
    'counterclockwise',
    'subtract',
    'intersect',
    'ratio',
    'assembly',
    'material',
    'pivot',
    'simulateAt',
    'inspect',
    '3DFACE',
    'exports',
  ])
    expect(system).toContain(rule);
  expect(response.json()).toMatchObject({
    scene: {
      parts: [
        { id: 'base', position: [5, 50, 0], material: 'aluminum', joint: { kind: 'motor' } },
        { id: 'bit', position: [5, 50, 0], link: { source: 'base' } },
      ],
    },
    actions: { simulateAt: 1, inspect: { assembly: 'Mount' }, exports: ['stl', 'csv'] },
  });
});

it('stages a local mesh without sending its vertices or faces to a provider', async () => {
  const mesh = {
    vertices: [
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    faces: [
      [0, 2, 1],
      [0, 1, 3],
      [0, 3, 2],
      [1, 2, 3],
    ],
  };
  const complete = vi.fn(async (request: LLMRequest) => {
    const user = JSON.parse(request.user);
    expect(user.attached).toBe('local');
    expect(user.scene.parts[0].mesh).toBeUndefined();
    return JSON.stringify({
      reply: 'Set steel',
      remove: [],
      upsert: [{ id: 'local', material: 'steel' }],
      actions: { inspect: { part: 'local' } },
    });
  });
  const app = buildApp({
    databasePath: ':memory:',
    boardClientFactory: async () => ({ model: 'fake', complete }),
  });
  try {
    await signIn(app);
    const response = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'claude',
        prompt: 'Import and set steel',
        modelEdit: {
          attached: 'local',
          selected: 'local',
          scene: { version: 1, parts: [{ ...modelPart('local', 'box', 0), shape: 'mesh', mesh }] },
        },
      },
    });
    expect(response.statusCode).toBe(200);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(response.json().scene.parts[0]).toMatchObject({ mesh, material: 'steel' });
  } finally {
    await app.close();
  }
});
