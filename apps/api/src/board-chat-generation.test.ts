import { afterEach, describe, expect, it, vi } from 'vitest';
import { DNS_DEMO, EMAIL_DEMO, modelPart } from '@opsis/schema';
import type { LLMRequest } from './harness/types.js';
import { signIn } from './test-session.js';
import { buildApp } from './app.js';
import type { FastifyInstance } from 'fastify';

const apps: FastifyInstance[] = [];
afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

const THREAD = '6f9d4c3a-1b2e-4f5a-8c7d-9e0f1a2b3c4d';
const wall = {
  id: 'wall',
  shape: 'rect',
  x: 0,
  y: 0,
  width: 240,
  height: 120,
  ink: 'ink',
  line: 'solid',
  strokeWidth: 2,
};
const board = {
  ...EMAIL_DEMO,
  version: 2,
  agent: 'claude',
  positions: Object.fromEntries(
    EMAIL_DEMO.nodes.map((node, index) => [node.id, { x: index * 300, y: 50 }]),
  ),
  drawingLayers: [{ id: 'plans', name: 'Plans' }],
  drawings: [{ ...wall, layerId: 'plans' }],
};

function setup(...outputs: object[]) {
  const complete = vi.fn(async () => JSON.stringify(outputs.shift() ?? EMAIL_DEMO));
  const factory = vi.fn(async () => ({ model: 'test', complete }));
  const app = buildApp({ databasePath: ':memory:', boardClientFactory: factory });
  void signIn(app);
  apps.push(app);
  return { app, complete };
}
const sent = (complete: ReturnType<typeof setup>['complete'], call = 0) =>
  (complete.mock.calls[call] as unknown as [LLMRequest])[0];

describe('chat generation', () => {
  it('sends the thread’s notes and outcomes and returns the reply and new notes', async () => {
    const { app, complete } = setup({
      ...EMAIL_DEMO,
      reply: 'I kept the retry loop you accepted.',
      memory: 'Reader wants retries shown.\nRejected: spam folder branch.',
    });
    const reply = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'claude',
        prompt: 'Now show the happy path only',
        board,
        thread: THREAD,
        memory: 'Reader wants retries shown.',
        conversation: [
          { role: 'user', text: 'Add a spam branch' },
          { role: 'assistant', text: 'Added it.', outcome: 'discarded' },
        ],
      },
    });
    const request = sent(complete);
    expect(request.system).toMatch(/Conversation: this request comes from a chat thread/);
    expect(JSON.parse(request.user)).toMatchObject({
      memory: 'Reader wants retries shown.',
      conversation: [{}, { outcome: 'discarded' }],
    });
    // The session belongs to the signed-in account, never to an id the browser chose.
    expect(request.session?.key).toMatch(new RegExp(`^[A-Za-z0-9_-]+/${THREAD}$`, 'u'));
    expect(request.session?.resumeSystem).toMatch(/^Continue as Opsis in this session/);
    expect(JSON.parse(request.session!.resumeUser)).toMatchObject({ lastOutcome: 'discarded' });
    expect(JSON.parse(request.session!.resumeUser)).not.toHaveProperty('conversation');
    expect(reply.statusCode).toBe(200);
    expect(reply.json().turn).toEqual({
      reply: 'I kept the retry loop you accepted.',
      memory: 'Reader wants retries shown.\nRejected: spam folder branch.',
    });
  });

  it('works drawing-first on focused drawings and sends their edits for review', async () => {
    const { app, complete } = setup({
      ...EMAIL_DEMO,
      reply: 'I dashed the wall.',
      memory: '',
      focusEdits: { update: [{ ...wall, line: 'dashed' }], remove: [] },
    });
    const reply = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'claude',
        prompt: 'Dash the wall',
        board: { ...board, drawings: [] },
        focus: { drawings: [wall] },
        priority: 'drawing',
      },
    });
    const request = sent(complete);
    expect(request.system).toMatch(/Focus: focus\.drawings are drawings the reader selected/);
    expect(request.system).toMatch(/Priority: drawing first/);
    expect(JSON.parse(request.user).focus).toEqual({ drawings: [wall] });
    expect(reply.statusCode).toBe(409);
    expect(reply.json().changes).toContain('Change your selected drawings: 1 updated, 0 removed');
    expect(reply.json().turn.focusEdits.update[0].line).toBe('dashed');
  });

  it('repairs once when an agent edits a drawing outside the focus', async () => {
    const { app, complete } = setup(
      {
        ...EMAIL_DEMO,
        reply: 'Done.',
        memory: '',
        focusEdits: { update: [{ ...wall, id: 'someone-else' }], remove: [] },
      },
      { ...EMAIL_DEMO, reply: 'Done.', memory: '' },
    );
    const reply = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'claude', prompt: 'Tidy', board, focus: { drawings: [wall] } },
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(sent(complete, 1).user).toMatch(/someone-else is not in focus/);
    expect(reply.statusCode).toBe(200);
  });

  it('lets the demo dash focused drawings and keep notes, without an agent', async () => {
    const { app, complete } = setup();
    const reply = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'demo',
        prompt: 'Dash the selected drawing',
        board,
        focus: { drawings: [wall] },
        memory: 'Reader asked: Explain email',
      },
    });
    expect(complete).not.toHaveBeenCalled();
    expect(reply.statusCode).toBe(200);
    const { turn } = reply.json();
    expect(turn.focusEdits.update).toEqual([{ ...wall, ink: 'coral', line: 'dashed' }]);
    expect(turn.memory).toBe(
      'Reader asked: Explain email\nReader asked: Dash the selected drawing',
    );
  });

  it('answers on several new pages when asked, repairing an invalid page once', async () => {
    const page = { ...DNS_DEMO, title: 'How the address is found' };
    const { app, complete } = setup(
      { ...EMAIL_DEMO, reply: 'Two pages.', morePages: [{ ...page, nodes: [] }] },
      { ...EMAIL_DEMO, reply: 'Two pages.', morePages: [page] },
    );
    const reply = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'claude', prompt: 'A deck on email and DNS', newPages: true },
    });
    expect(reply.statusCode).toBe(200);
    expect(reply.json()).toMatchObject({
      title: EMAIL_DEMO.title,
      morePages: [{ title: 'How the address is found', nodes: DNS_DEMO.nodes }],
    });
    // The pages instructions and a schema for further pages go to the agent.
    const request = sent(complete);
    expect(request.system).toContain('Pages: the reader asked for this answer on new pages');
    expect(request.system).toContain('"morePages"');
    expect(request.system).toContain('"$ref":"#/$defs/node"');
    expect(sent(complete, 1).user).toContain('Repair your previous invalid JSON');

    // Without the request, further pages are not offered, and any returned are left out.
    const plain = setup({ ...EMAIL_DEMO, morePages: [page] });
    const single = await plain.app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'claude', prompt: 'Explain email' },
    });
    expect(single.statusCode).toBe(200);
    expect(single.json().morePages).toBeUndefined();
    expect(sent(plain.complete).system).not.toContain('morePages');
  });

  it('lets the demo answer on two pages', async () => {
    const { app } = setup();
    const reply = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'demo', prompt: 'A deck on email and DNS', newPages: true },
    });
    expect(reply.json()).toMatchObject({
      title: EMAIL_DEMO.title,
      morePages: [{ title: DNS_DEMO.title }],
    });
  });
});

describe('choosing the visual for a chat turn', () => {
  const scene = { version: 1, parts: [] };
  const plan = {
    title: 'Workshop',
    description: 'Top view',
    nodes: [],
    edges: [],
    drawings: [wall],
    reply: 'The plan shows the workshop.',
  };
  it('accepts a standalone drawing in one turn and keeps that choice on resume', async () => {
    const { app, complete } = setup(plan);
    const result = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'claude',
        prompt: 'Sketch a workshop floor plan',
        priority: 'drawing',
        thread: THREAD,
      },
    });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({ nodes: [], edges: [], drawings: [wall] });
    expect(complete).toHaveBeenCalledTimes(1);
    const request = sent(complete);
    for (const instructions of [request.system, request.session?.resumeSystem]) {
      expect(instructions).toContain('nodes: []');
      expect(instructions).toContain('flowchart');
    }
  });
  it('repairs a blank answer and rejects dangling anchors even with no concepts', async () => {
    for (const invalid of [[], [{ ...wall, anchorId: 'missing' }]]) {
      const { app, complete } = setup({ ...plan, drawings: invalid }, plan);
      const result = await app.inject({
        method: 'POST',
        url: '/v1/boards/generate',
        payload: { agent: 'codex', prompt: 'A workshop plan' },
      });
      expect(complete).toHaveBeenCalledTimes(2);
      expect(result.statusCode).toBe(200);
      expect(result.json().drawings).toEqual([wall]);
    }
  });
  it('lets the agent choose a real editable solid without a construction flowchart', async () => {
    const plate = {
      id: 'plate',
      name: 'Plate',
      shape: 'box',
      size: [160, 60, 10],
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      color: '#345678',
      material: 'steel',
      joint: { kind: 'hinge', axis: 'Y', travel: 90, pivot: [-80, 0, 0], period: 2 },
    };
    const { app, complete } = setup({
      title: 'Hinged plate',
      description: 'Steel',
      nodes: [],
      edges: [],
      reply: 'Inspect this hinge.',
      modelEdits: { upsert: [plate], remove: [], actions: { inspect: {}, simulateAt: 1 } },
    });
    const result = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'codex',
        thread: THREAD,
        prompt: 'Create a plate on a hinge',
        modelBase: scene,
      },
    });
    expect(result.statusCode).toBe(200);
    expect(result.json().modelProposal).toMatchObject({
      scene: { parts: [plate] },
      actions: { simulateAt: 1, inspect: {} },
    });
    expect(complete).toHaveBeenCalledTimes(1);
    const request = sent(complete);
    expect(request.session?.resumeSystem).toContain('modelEdits');
    expect(JSON.parse(request.user).scene).toEqual(scene);
  });
  it('still accepts a process with real connections when a model canvas is available', async () => {
    const { app } = setup(EMAIL_DEMO);
    const result = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'claude',
        prompt: 'Draw the flow of an email from sender to reader',
        modelBase: scene,
      },
    });
    expect(result.statusCode).toBe(200);
    expect(result.json().nodes).toEqual(EMAIL_DEMO.nodes);
    expect(result.json().edges).toEqual(EMAIL_DEMO.edges);
  });
});

it('can review a focused drawing on a page without concepts or an agent sketch', async () => {
  const { app, complete } = setup({
    title: 'Plan',
    description: 'Door',
    nodes: [],
    edges: [],
    reply: 'Dashed.',
    focusEdits: { update: [{ ...wall, line: 'dashed' }], remove: [] },
  });
  const result = await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'codex',
      prompt: 'Dash that wall',
      board: { ...board, nodes: [], edges: [], positions: {}, drawings: [] },
      focus: { drawings: [wall] },
    },
  });
  expect(complete).toHaveBeenCalledTimes(1);
  expect(result.statusCode).toBe(409);
  expect(result.json().candidate.nodes).toEqual([]);
  expect(result.json().turn.focusEdits.update[0].line).toBe('dashed');
});

it('keeps Grok CLI visual choice within its bounded argument for an ordinary Chat turn', async () => {
  const { app, complete } = setup(EMAIL_DEMO);
  await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'grok',
      settings: { model: 'grok-4.7', effort: 'low', connection: 'cli' },
      thread: THREAD,
      prompt: 'Explain email',
      modelBase: { version: 1, parts: [] },
    },
  });
  const request = sent(complete);
  expect(request.system).toContain('modelEdits');
  expect(JSON.stringify(request.system + request.user).length).toBeLessThan(30000);
});

it('preserves local mesh data on a model follow-up and repairs a conflicting graph once', async () => {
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
  const modelBase = {
    version: 1,
    parts: [{ ...modelPart('local', 'box', 0), shape: 'mesh', mesh }],
  };
  const modelEdits = { upsert: [{ id: 'local', material: 'steel' }], remove: [] };
  const answer = { title: 'Plate', description: 'Steel plate', reply: 'Set steel', modelEdits };
  const { app, complete } = setup(
    { ...EMAIL_DEMO, ...answer },
    { ...answer, nodes: [], edges: [] },
  );
  const result = await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'claude',
      thread: THREAD,
      prompt: 'Make the plate steel',
      modelBase,
      board: { ...board, model3d: modelBase },
    },
  });
  expect(complete).toHaveBeenCalledTimes(2);
  for (const user of [sent(complete).user, sent(complete).session?.resumeUser]) {
    expect(user).toContain('local');
    expect(user).not.toContain('vertices');
    expect(user).not.toContain('faces');
  }
  expect(result.statusCode).toBe(200);
  expect(result.json().modelProposal.scene.parts[0]).toMatchObject({ material: 'steel', mesh });
});

it('guides town requests to the 3D scene and repairs an out-of-range proposal once', async () => {
  const answer = {
    title: 'Town',
    description: 'Cross-town traffic',
    nodes: [],
    edges: [],
    reply: 'Preview traffic.',
  };
  const town = { columns: 40, rows: 30, vehicles: 64, packets: 5, crossings: 'bridge' };
  const { app, complete } = setup(
    { ...answer, modelEdits: { remove: [], upsert: [], town: { ...town, vehicles: 300 } } },
    { ...answer, modelEdits: { remove: [], upsert: [], town } },
  );
  const result = await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'claude',
      thread: THREAD,
      prompt: 'Build a miniature town with 64 cars and a data network',
      modelBase: { version: 1, parts: [] },
    },
  });
  expect(result.statusCode).toBe(200);
  expect(result.json().modelProposal.scene).toMatchObject({ parts: [], wireframe: true, town });
  expect(complete).toHaveBeenCalledTimes(2);
  expect(sent(complete).system).toContain('modelEdits.town');
  expect(sent(complete).session?.resumeSystem).toContain('modelEdits.town');
  expect(sent(complete).session?.resumeSystem).toContain('actions.analyze');
});

it('builds a minimal town in demo Chat and updates its simulation in the Model assistant', async () => {
  const { app } = setup();
  const request = (prompt: string, data: object) =>
    app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'demo', prompt, ...data },
    });
  const initial = await request(
    'Build a miniature town, 5 by 5, just grids and boxes in lines like a graph',
    { modelBase: { version: 1, parts: [] } },
  );
  const scene = initial.json().modelProposal?.scene;
  expect(scene).toMatchObject({
    parts: [],
    wireframe: true,
    town: { columns: 5, rows: 5, packets: 0, vehicles: 0 },
  });
  const update = await request('Add 12 cars and 4 packets per tick, one bridge, simulate at 2 s', {
    modelEdit: { scene },
  });
  expect(update.json()).toMatchObject({
    scene: { town: { ...scene.town, vehicles: 12, packets: 4, crossings: 'bridge' } },
    actions: { simulateAt: 2 },
  });
  const reset = await request(
    'Keep my town. No traffic or data packets. Open streets and shaded boxes.',
    {
      modelEdit: { scene: update.json().scene },
    },
  );
  expect(reset.json().scene).toEqual({ ...scene, wireframe: false });
  const large = await request('Build a 65x65 wireframe city', {
    modelBase: { version: 1, parts: [] },
  });
  expect(large.statusCode).toBe(400);
});

it('keeps a request for one box per block with no flowchart static and connected', async () => {
  const { app } = setup();
  const result = await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'demo',
      prompt:
        'Make a 25 building miniature town, one box per block. No flowchart, no traffic or packets.',
      modelBase: { version: 1, parts: [] },
    },
  });
  expect(result.json().modelProposal?.scene).toMatchObject({
    parts: [],
    town: { columns: 5, rows: 5, crossings: 'open', packets: 0, vehicles: 0 },
  });
});

it('keeps a repair for disjoint model parts in 3D without asking for a replacement diagram', async () => {
  const proposal = (x: number) => ({
    title: 'Plate',
    description: 'Cut',
    reply: 'Preview',
    nodes: [],
    edges: [],
    modelEdits: {
      upsert: [
        { ...modelPart('plate', 'box', 0), operation: { kind: 'subtract', tool: 'bore' } },
        { ...modelPart('bore', 'cylinder', 0), size: [20, 120, 20], position: [x, 50, 0] },
      ],
      remove: [],
    },
  });
  const { app, complete } = setup(proposal(200), proposal(0));
  const result = await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'codex',
      prompt: 'Cut a hole through a plate',
      modelBase: { version: 1, parts: [] },
    },
  });
  expect(complete).toHaveBeenCalledTimes(2);
  const repair = sent(complete, 1);
  expect(repair.user).toContain('bore misses plate');
  expect(repair.user).toContain('corrected 3D proposal');
  expect(result.json().modelProposal.scene.parts[1].position).toEqual([0, 50, 0]);
});

it.each([
  { size: [160, 10, 60], rotation: [0, 0, 0], axis: 'Z' },
  { size: [160, 60, 10], rotation: [90, 0, 0], axis: 'Z' },
  { size: [160, 10, 60], rotation: [90, 0, 0], axis: 'Y' },
])(
  'repairs a hinge perpendicular to the specified edge after rotating $size by $rotation',
  async ({ size, rotation, axis }) => {
    const answer = (direction: string) => ({
      title: 'Plate',
      description: 'Swing',
      reply: 'Preview plate',
      modelEdits: {
        remove: [],
        upsert: [
          {
            ...modelPart('plate', 'box', 0),
            size,
            rotation,
            joint: { kind: 'hinge', axis: direction, travel: 90, period: 2, pivot: [-80, 0, 0] },
          },
        ],
      },
    });
    const { app, complete } = setup(answer(axis === 'Z' ? 'Y' : 'Z'), answer(axis));
    const result = await app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: {
        agent: 'codex',
        prompt: 'Build a plate. Hinge the left 60 mm edge through 90 degrees.',
        modelBase: { version: 1, parts: [] },
      },
    });
    expect(complete).toHaveBeenCalledTimes(2);
    expect(sent(complete, 1).user).toContain('60 mm edge runs along ' + axis);
    expect(result.json().modelProposal.scene.parts[0].joint.axis).toBe(axis);
  },
);

it('proposes a load-driven drop in Chat and checks collisions without changing the scene', async () => {
  const { app } = setup();
  const request = (prompt: string, data: object) =>
    app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'demo', prompt, ...data },
    });
  const drop = await request('Build a drop test', { modelBase: { version: 1, parts: [] } });
  const proposal = drop.json().modelProposal;
  expect(proposal).toMatchObject({
    actions: { analyze: true, simulateAt: 0.1 },
    scene: {
      parts: [
        {
          material: 'steel',
          joint: { kind: 'slider', axis: 'Y', responsive: true },
          load: { force: [0, -10, 0] },
        },
        { name: 'Landing pad' },
      ],
    },
  });
  const scene = proposal.scene;
  const query = await request('Check collisions at 0.25 s', { modelEdit: { scene } });
  expect(query.json()).toMatchObject({ scene, actions: { analyze: true, simulateAt: 0.25 } });
  const cleared = await request('Clear load', {
    modelEdit: { scene, selected: scene.parts[0].id },
  });
  expect(cleared.json().scene.parts[0].load).toBeUndefined();
});

it('previews impacts through both demo paths and keeps an explicit zero distinct from switching them off', async () => {
  const { app } = setup();
  const request = (prompt: string, data: object) =>
    app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'demo', prompt, ...data },
    });
  const initial = { version: 1, parts: [] };
  const bounce = await request('Build a bounce test', { modelBase: initial });
  const proposal = bounce.json().modelProposal;
  expect(bounce.json().nodes).toBeUndefined();
  expect(proposal).toMatchObject({
    scene: {
      restitution: 0.6,
      parts: [
        {
          name: 'Steel cube',
          joint: { kind: 'slider', axis: 'Y', responsive: true, travel: 450, period: 1 },
        },
        { name: 'Landing pad', position: [0, -10, 0] },
      ],
    },
    actions: { analyze: true, simulateAt: 0.1 },
  });
  const scene = proposal.scene;
  const sample = await request('Build a bounce test at 0.4 s', { modelEdit: { scene: initial } });
  expect(sample.json()).toMatchObject({ scene, actions: { analyze: true, simulateAt: 0.4 } });
  const check = await request('Show impulse at 0.4 s', { modelBase: scene });
  expect(check.json().modelProposal).toMatchObject({
    scene,
    actions: { analyze: true, simulateAt: 0.4 },
  });
  const catchIt = await request('Set restitution to 0', { modelEdit: { scene } });
  expect(catchIt.json().scene).toEqual({ ...scene, restitution: 0 });
  const caught = await request('Build a bounce test with zero restitution', {
    modelEdit: { scene: initial },
  });
  expect(caught.json().scene).toEqual(catchIt.json().scene);
  const disable = await request('Disable impacts', { modelBase: caught.json().scene });
  expect(disable.json().modelProposal.scene).toEqual({ ...initial, parts: scene.parts });
  const bad = await request('Set restitution to 1.2', { modelEdit: { scene } });
  expect(bad.statusCode).toBe(400);
});

it('keeps cantilever deformation queries separate from changing the model or drawing a process', async () => {
  const { app } = setup();
  const ask = (prompt: string, data: object) =>
    app.inject({
      method: 'POST',
      url: '/v1/boards/generate',
      payload: { agent: 'demo', prompt, ...data },
    });
  const blank = { version: 1, parts: [] };
  const prompt = 'Build a cantilever';
  const initial = await ask(prompt, { modelBase: blank });
  const proposal = initial.json().modelProposal;
  expect(proposal).toMatchObject({
    actions: { analyze: true },
    scene: {
      parts: [
        {
          name: 'Cantilever',
          material: 'aluminum',
          size: [200, 20, 10],
          elasticity: { axis: 'X', modulus: 69, fixed: 'negative' },
          load: { force: [0, -10, 0], offset: [100, 0, 0] },
        },
      ],
    },
  });
  const built = await ask(prompt, { modelEdit: { scene: blank } });
  expect(built.json()).toEqual(proposal);
  const { scene } = proposal;
  const result = await ask('Show tip deflection and stress', { modelBase: scene });
  expect(result.json().modelProposal).toMatchObject({ scene, actions: { analyze: true } });
  const cleared = await ask('Clear elasticity', {
    modelEdit: { scene, selected: scene.parts[0].id },
  });
  expect(cleared.json().scene.parts[0]).not.toHaveProperty('elasticity');
  expect(cleared.json().scene.parts[0].load).toEqual(scene.parts[0].load);
  const diagram = await ask('Build a flowchart about an email bounce test', { modelBase: blank });
  expect(diagram.json().modelProposal).toBeUndefined();
  expect(diagram.json().nodes.length).toBeGreaterThan(0);
});

it('repairs a proposal omitting the requested restitution and includes impact rules in resumed Chat', async () => {
  const cube = {
    ...modelPart('block', 'box', 0),
    position: [0, 300, 0],
    material: 'steel',
    joint: {
      kind: 'slider',
      axis: 'Y',
      responsive: true,
      pivot: [0, 0, 0],
      travel: 400,
      period: 2,
    },
  };
  const modelEdits = {
    remove: [],
    upsert: [cube, modelPart('pad', 'box', 0)],
    actions: { analyze: true },
  };
  const answer = {
    title: 'Bounce',
    description: 'Cube rebounding on a pad',
    nodes: [],
    edges: [],
    reply: 'Preview the rebound.',
  };
  const { app, complete } = setup(
    { ...answer, modelEdits },
    { ...answer, modelEdits: { ...modelEdits, restitution: 0.7 } },
  );
  const result = await app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      thread: THREAD,
      agent: 'codex',
      prompt: 'Model a cube bouncing on a pad with restitution 0.7.',
      modelBase: { version: 1, parts: [] },
    },
  });
  expect(complete).toHaveBeenCalledTimes(2);
  expect(sent(complete).session?.resumeSystem).toContain('restitution');
  expect(sent(complete).session?.resumeSystem).toContain('elasticity');
  expect(sent(complete, 1).user).toContain('restitution');
  expect(result.json().modelProposal.scene.restitution).toBe(0.7);

  const modelBase = result.json().modelProposal.scene;
  const followup = setup({
    ...answer,
    modelEdits: { remove: [], upsert: [], actions: { analyze: true } },
  });
  const inspect = await followup.app.inject({
    method: 'POST',
    url: '/v1/boards/generate',
    payload: {
      agent: 'grok',
      settings: { model: 'grok-4.7', effort: 'low', connection: 'cli' },
      thread: THREAD,
      prompt: 'Check whether this model has restitution 0.5. Do not change it.',
      modelBase,
    },
  });
  expect(followup.complete).toHaveBeenCalledTimes(1);
  expect(inspect.json().modelProposal.scene).toEqual(modelBase);
  const { system, user } = sent(followup.complete);
  expect(JSON.stringify(system + '\n\n' + user).length).toBeLessThan(30000);
});
