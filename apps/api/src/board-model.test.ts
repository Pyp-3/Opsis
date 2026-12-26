import { expect, it, vi } from 'vitest';
import { modelPart } from '@opsis/schema';
import { buildApp } from './app.js';
import { signIn } from './test-session.js';
import type { LLMRequest } from './harness/types.js';
import { HarnessError } from './harness/errors.js';

async function run(complete: (request: LLMRequest) => Promise<string>, prompt = 'Add a sphere') {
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
        prompt,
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
    'actions.analyze',
    'joint.responsive',
    'gravity',
    'offset',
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

it('supplies evaluated dimensions and instructions for joints and bores without changing the stored link', async () => {
  const app = buildApp({
    databasePath: ':memory:',
    boardClientFactory: async () => ({ model: 'fake', complete }),
  });
  const source = modelPart('plate', 'box', 0);
  const driven = {
    ...modelPart('wheel', 'cylinder', 1),
    link: { source: 'plate', axis: 'X', ratio: 0.3 },
  };
  const complete = vi.fn<(request: LLMRequest) => Promise<string>>(async () =>
    JSON.stringify({ reply: 'Inspect', remove: [], upsert: [], actions: { inspect: {} } }),
  );
  try {
    await signIn(app);
    const result = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'claude',
        prompt: 'Measure this wheel',
        modelEdit: { scene: { version: 1, parts: [source, driven] } },
      },
    });
    expect(result.statusCode).toBe(200);
    expect(result.json().scene.parts[1]).toEqual(driven);
    const { system, user } = complete.mock.calls[0]![0];
    expect(JSON.parse(user).scene.parts[1].size).toEqual([30, 100, 100]);
    expect(system).toContain('parallel to the hinge edge');
    expect(system).toContain('one upsert per ID');
    expect(system).toContain('axial bore');
  } finally {
    await app.close();
  }
});

it('repairs a rotated cutter that misses the base and identifies both parts', async () => {
  const complete = vi.fn(async (request: LLMRequest) =>
    JSON.stringify({
      reply: 'Cut',
      remove: [],
      upsert: [
        { id: 'base', operation: { kind: 'subtract', tool: 'bit' } },
        {
          ...modelPart('bit', 'cylinder', 0),
          size: [10, 140, 10],
          rotation: [0, 0, 90],
          position: [0, request.user.includes('bit misses base') ? 50 : 115, 0],
        },
      ],
    }),
  );
  const result = await run(complete);
  expect(complete).toHaveBeenCalledTimes(2);
  expect(result.statusCode).toBe(200);
  expect(result.json().scene.parts[1].position).toEqual([0, 50, 0]);
});

it.each(['across the shaft', 'motor on shaft', 'shaft too wide for bore'])(
  'repairs a wheel with axial bore and %s',
  async (fault) => {
    const complete = vi.fn(async (request: LLMRequest) => {
      const repaired = request.user.includes('Align all three cylinders along X');
      const wrongPart = !repaired && fault === 'motor on shaft';
      const joint = { kind: 'motor', axis: 'X', pivot: [0, 0, 0], travel: 360, period: 1 };
      const rotation = repaired || fault !== 'across the shaft' ? [0, 0, -90] : [90, 0, 0];
      const cylinder = (id: string, size: number[]) => ({
        ...modelPart(id, 'cylinder', 0),
        size,
        rotation,
        position: [0, 0, 0],
      });
      return JSON.stringify({
        reply: 'Wheel',
        remove: [],
        upsert: [
          {
            ...cylinder(
              'shaft',
              !repaired && fault === 'shaft too wide for bore' ? [160, 20, 20] : [20, 160, 20],
            ),
            rotation: [0, 0, 90],
            joint: wrongPart ? joint : undefined,
          },
          {
            ...cylinder('wheel', [60, 15, 60]),
            operation: { kind: 'subtract', tool: 'cut' },
            joint: wrongPart ? undefined : joint,
          },
          cylinder('cut', [20, 17, 20]),
        ],
      });
    });
    const result = await run(
      complete,
      'Build a shaft 160 mm long along X and a wheel with a 20 mm axial bore. Rotate the wheel around the shaft.',
    );
    expect(complete).toHaveBeenCalledTimes(2);
    expect(result.statusCode).toBe(200);
    expect(result.json().scene.parts[2].joint.kind).toBe('motor');
    expect(result.json().scene.parts[2].rotation).toEqual([0, 0, -90]);
  },
);

it('repairs a spring that would ignore an explicitly requested unloaded equilibrium and force', async () => {
  const complete = vi.fn(async (request: LLMRequest) =>
    JSON.stringify({
      reply: 'Loaded spring',
      remove: [],
      gravity: 0,
      upsert: [
        {
          id: 'base',
          material: 'steel',
          load: { force: [0, -10, 0], offset: [0, 0, 0] },
          joint: {
            kind: 'spring',
            axis: 'Y',
            travel: 0,
            pivot: [0, 0, 0],
            period: 0.4,
            responsive: request.user.includes('joint.responsive:true'),
          },
        },
      ],
      actions: { simulateAt: 0.2, analyze: true },
    }),
  );
  const response = await run(
    complete,
    'Replace the slider with a vertical damped spring, 0 mm unloaded travel. Keep the load and show motion.',
  );
  expect(response.statusCode).toBe(200);
  expect(response.json().scene.parts[0].joint.responsive).toBe(true);
  expect(complete).toHaveBeenCalledTimes(2);
});

it('requests a fixed end and a modulus when a cantilever proposal omits requested deflection', async () => {
  const complete = vi.fn(async (request: LLMRequest) =>
    JSON.stringify({
      reply: 'Check the loaded bar.',
      remove: [],
      actions: { analyze: true },
      upsert: [
        {
          ...modelPart('beam', 'box', 4),
          size: [200, 20, 10],
          material: 'aluminum',
          load: { force: [0, -10, 0], offset: [100, 0, 0] },
          ...(request.user.includes('elasticity') && {
            elasticity: { axis: 'X', modulus: 69, fixed: 'negative' },
          }),
        },
      ],
    }),
  );
  const result = await run(complete, 'Build an aluminum cantilever and show its deflection.');
  expect(result.statusCode).toBe(200);
  expect(complete).toHaveBeenCalledTimes(2);
  expect(complete.mock.calls[0]![0].system).toContain('GPa');
  expect(result.json().scene.parts[1].elasticity).toEqual({
    axis: 'X',
    modulus: 69,
    fixed: 'negative',
  });
});
