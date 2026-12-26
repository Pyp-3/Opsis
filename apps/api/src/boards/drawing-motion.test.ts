import { BoardGraphSchema, drawingPose, EMAIL_DEMO, type AgentDrawing } from '@opsis/schema';
import { describe, expect, it } from 'vitest';
import type { LLMRequest } from '../harness/types.js';
import { generateBoard } from './generate.js';

const modelBase = { version: 1, parts: [] };
const prompt = 'Animate a 2D bouncing ball';
const page = { title: 'Ball', description: '', nodes: [], edges: [] };
const board = { ...page, version: 2, agent: 'claude', positions: {} };
const ball: AgentDrawing = {
  id: 'ball',
  shape: 'ellipse',
  x: 0,
  y: 0,
  width: 50,
  height: 50,
  ink: 'coral',
  fill: true,
  line: 'solid',
  strokeWidth: 2,
};
const falling = {
  ...ball,
  motion: {
    keyframes: [
      { time: 1, y: 120 },
      { time: 2, y: 0 },
    ],
  },
};
const animated = { ...page, drawings: [falling] };

async function ask(request: object, ...outputs: object[]) {
  const requests: LLMRequest[] = [];
  const schemas: (string | undefined)[] = [];
  const progress: unknown[] = [];
  const result = await generateBoard(
    {
      agent: 'claude',
      thread: '6f9d4c3a-1b2e-4f5a-8c7d-9e0f1a2b3c4d',
      prompt,
      modelBase,
      ...request,
    },
    async (_agent, _settings, schema) => {
      schemas.push(schema);
      return {
        model: 'test',
        async complete(input) {
          requests.push(input);
          return JSON.stringify(outputs.shift() ?? {});
        },
      };
    },
    {
      signal: new AbortController().signal,
      account: 'test',
      pause: async () => {},
      progress: (event) => progress.push(event),
    },
    async () => ({ documents: [], files: [] }),
  );
  return { ...result, requests, schema: schemas[0], progress };
}

describe('Chat drawing animation', () => {
  it('streams one ball and a static floor, then retimes the same trajectory', async () => {
    const made = await ask({ agent: 'demo' });
    expect(made.status).toBe(200);
    expect(made.body).toMatchObject({ nodes: [], edges: [] });
    const drawings = (made.body as { drawings: AgentDrawing[] }).drawings;
    expect(drawings).toHaveLength(2);
    expect(made.progress).toContainEqual({
      type: 'drawing',
      drawing: expect.objectContaining({ id: 'ball' }),
    });
    const moving = drawings.find((item) => item.id === 'ball')!;
    const floor = drawings.find((item) => item.id === 'floor')!;
    expect(floor.motion).toBeUndefined();
    expect(moving).toMatchObject({ shape: 'ellipse', fill: true });
    const pose = (t: number) => drawingPose(moving.motion!, t);
    expect(pose(0)).toMatchObject({ x: 0, y: 0 });
    expect(pose(1).x).toBe(180);
    expect(moving.y! + moving.height! + pose(1).y).toBe(floor.points![0]![1]);
    expect(pose(0.5).y).toBeCloseTo(pose(1).y / 4);
    expect(pose(1.5).y).toBeCloseTo(pose(0.5).y);
    expect(pose(2)).toMatchObject({ x: 360, y: 0 });
    const slower = await ask({
      agent: 'demo',
      prompt: 'Make the animation slower',
      board: { ...board, drawings },
    });
    const retimed = {
      ...moving,
      motion: {
        keyframes: moving.motion!.keyframes.map((frame) => ({ ...frame, time: frame.time * 2 })),
      },
    };
    expect(slower.body).toMatchObject({
      nodes: [],
      edges: [],
      drawings: expect.arrayContaining([floor, retimed]),
    });
  });

  it.each([
    ['a 3D proposal', { ...page, modelEdits: { upsert: [], remove: [] } }],
    ['a stray flowchart', { ...EMAIL_DEMO, drawings: [falling] }],
    ['a static sketch', { ...page, drawings: [ball] }],
    [
      'identical poses',
      {
        ...page,
        drawings: [
          {
            ...ball,
            motion: {
              keyframes: [
                { time: 0, x: 10 },
                { time: 2, x: 10 },
              ],
            },
          },
        ],
      },
    ],
  ])(
    'repairs %s once for an explicit 2D animation, including in a resumed session',
    async (_reason, invalid) => {
      const result = await ask({}, invalid, animated);
      expect(result.requests).toHaveLength(2);
      expect(result.schema).toContain('"keyframes"');
      expect(result.schema).not.toContain('"modelEdits"');
      expect(result.requests[0]?.system).toContain('motion.keyframes');
      expect(result.requests[0]?.session?.resumeSystem).toContain('motion.keyframes');
      expect(result.requests[1]?.session?.resumeUser).toContain('motion.keyframes');
      expect(result).toMatchObject({ status: 200, body: animated });
    },
  );

  it('proposes edits on the selected reader drawing instead of copying it into the agent sketch', async () => {
    const result = await ask(
      { prompt: 'Animate my selected drawing', board, focus: { drawings: [ball] } },
      animated,
      { ...page, focusEdits: { update: [falling], remove: [] } },
    );
    expect(result.requests).toHaveLength(2);
    expect(result).toMatchObject({
      status: 409,
      body: { candidate: page, turn: { focusEdits: { update: [falling] } } },
    });
  });

  it('distinguishes a timed movement from a static move or a color edit', async () => {
    const focus = { drawings: [ball] };
    const moved = { ...ball, y: 120 };
    const staticEdit = { ...page, focusEdits: { update: [moved], remove: [] } };
    const timed = await ask(
      { prompt: 'Move my drawing down 120 units over 1 second', board, focus },
      staticEdit,
      { ...page, focusEdits: { update: [falling], remove: [] } },
    );
    expect(timed.requests).toHaveLength(2);
    expect(timed.schema).toContain('"keyframes"');
    const placed = await ask(
      { prompt: 'Move my drawing down 120 units', board, focus },
      staticEdit,
    );
    expect(placed.requests).toHaveLength(1);
    expect(placed.schema).not.toContain('"keyframes"');
    const colored = await ask(
      {
        prompt: 'Keep the animation but make the ball gold',
        board: { ...board, drawings: [falling] },
      },
      { ...page, sketchEdits: { put: [{ ...falling, ink: 'gold' }], remove: [] } },
    );
    expect(colored.requests).toHaveLength(1);
    expect(colored).toMatchObject({
      status: 409,
      body: { candidate: { drawings: [{ ...falling, ink: 'gold' }] } },
    });
  });

  it('keeps the timing and pivot on a focused Demo drawing and reports out-of-range retiming', async () => {
    const spin = { ...ball, motion: { pivot: [12, 0], keyframes: [{ time: 40, rotation: 360 }] } };
    const slow = { ...board, drawings: [] };
    const request = {
      agent: 'demo',
      prompt: 'Make it slower',
      board: slow,
      focus: { drawings: [spin] },
    };
    const result = await ask(request);
    const slower = {
      ...ball,
      motion: { pivot: [12, 0], keyframes: [{ time: 80, rotation: 360 }] },
    };
    expect(result).toMatchObject({
      status: 200,
      body: { turn: { focusEdits: { update: [slower] } } },
    });
    expect(result.body).not.toHaveProperty('drawings');
    const tooSlow = await ask({ ...request, focus: { drawings: [slower] } });
    expect(tooSlow.status).toBe(400);
  });

  it('retimes selected agent artwork without dropping the other drawings or adding concepts', async () => {
    const other = { ...falling, id: 'other' };
    const slower = {
      ...ball,
      motion: {
        keyframes: [
          { time: 2, y: 120 },
          { time: 4, y: 0 },
        ],
      },
    };
    const result = await ask(
      {
        prompt: 'Make it slower',
        board: { ...board, drawings: [falling, other] },
        focus: { drawings: [], sketchIds: ['ball'] },
        agent: 'grok',
        settings: { model: 'grok-4.7', effort: 'low', connection: 'cli' },
      },
      { ...page, sketchEdits: { put: [slower], remove: [] } },
    );
    expect(result).toMatchObject({
      status: 409,
      body: { candidate: { ...page, drawings: [slower, other] } },
    });
    expect(result.schema).toContain('"keyframes"');
    const request = result.requests[0]!;
    expect(JSON.stringify(request.system + '\n\n' + request.user).length).toBeLessThan(30000);
  });

  it('leaves ordinary diagrams, static drawings and 3D mechanisms available', async () => {
    const bounce = await ask({ agent: 'demo', prompt: 'Build a bounce test' });
    expect(bounce.body).toHaveProperty('modelProposal');
    const model = await ask({ prompt: 'Animate a 3D hinged bracket' }, EMAIL_DEMO);
    expect(model.schema).toContain('"modelEdits"');
    for (const text of [
      'Explain animation with a flowchart',
      'Draw a static 2D ball without animation',
      'Animate the email process',
    ]) {
      const result = await ask({ prompt: text }, EMAIL_DEMO);
      expect(result.status).toBe(200);
      expect(result.requests).toHaveLength(1);
    }
    expect(BoardGraphSchema.parse(animated)).toMatchObject(animated);
  });
});

describe('Chat chooses the requested medium', () => {
  const column =
    'Make a fixed 20 by 1000 by 10 mm steel column in XYZ, axis Y, bottom end fixed. Apply 2000 N vertically downward at the center of its top face. Calculate axial compression with gravity off and Young’s modulus 200 GPa.';
  const solid = {
    ...page,
    title: 'Column',
    reply: 'I loaded the free tip.',
    modelEdits: {
      upsert: [
        {
          id: 'column',
          name: 'Steel column',
          shape: 'box',
          material: 'steel',
          size: [20, 1000, 10],
          position: [0, 500, 0],
          rotation: [0, 0, 0],
          color: '#445566',
          elasticity: { axis: 'Y', fixed: 'negative', modulus: 200 },
          load: { force: [0, -2000, 0], offset: [0, 500, 0] },
        },
      ],
      remove: [],
      gravity: 0,
      actions: { analyze: true },
    },
  };
  const diagram = { ...page, drawings: [ball] };

  it('repairs a valid sketch returned for a dimensioned physical model and analysis', async () => {
    const result = await ask({ prompt: column }, diagram, solid);
    expect(result.requests).toHaveLength(2);
    expect(result.requests[1]?.user).toContain('3D proposal with modelEdits');
    expect(result).toMatchObject({
      status: 200,
      body: { modelProposal: { scene: { parts: solid.modelEdits.upsert } } },
    });
    const failed = await ask(
      { prompt: 'Build a 150×30×12 mm cantilever with E=69 GPa and compute deflection.' },
      diagram,
      diagram,
    );
    expect(failed.requests).toHaveLength(2);
    expect(failed.status).toBe(502);
  });

  it('respects an explicit diagram or a request without a model canvas', async () => {
    for (const options of [
      { prompt: column + ' Only return a 2D diagram.' },
      { prompt: column, modelBase: undefined },
    ]) {
      const result = await ask(options, diagram);
      expect(result.requests).toHaveLength(1);
      expect(result.body).toMatchObject(diagram);
    }
  });

  it('animates a 2D drawing for Play the process even when the background stays static', async () => {
    const result = await ask(
      { prompt: 'Animate a 2D ball with Play the process, keeping the floor static.' },
      diagram,
      animated,
    );
    expect(result.requests).toHaveLength(2);
    expect(result.body).toMatchObject(animated);
  });

  it('fits a mixed graph and animation request in the compact CLI prompt', async () => {
    const result = await ask(
      {
        prompt: 'Animate a 2D ball beside a flowchart of the steps',
        agent: 'grok',
        settings: { model: 'grok-4.7', effort: 'low', connection: 'cli' },
      },
      { ...EMAIL_DEMO, drawings: [falling] },
    );
    const request = result.requests[0]!;
    expect(JSON.stringify(request.system + '\n\n' + request.user).length).toBeLessThan(30000);
    expect(result.status).toBe(200);
  });
});

it('repairs a requested fade that stayed fully opaque even when another object moves', async () => {
  const title = {
    id: 'title',
    shape: 'text',
    x: 0,
    y: 0,
    text: 'One turn',
    ink: 'ink',
    strokeWidth: 2,
    line: 'solid',
  };
  const still = { ...title, motion: { keyframes: [{ time: 1, opacity: 1 }] } };
  const fading = {
    ...title,
    motion: {
      keyframes: [
        { time: 0, opacity: 0 },
        { time: 1, opacity: 1 },
      ],
    },
  };
  const result = await ask(
    { prompt: 'Animate a 2D wheel. Fade a short title in over the first second.' },
    { ...page, drawings: [falling, still] },
    { ...page, drawings: [falling, fading] },
  );
  expect(result.requests).toHaveLength(2);
  expect(result.requests[1]!.user).toContain('opacity');
  expect(result.body).toMatchObject({ drawings: [falling, fading] });
});

it('offers only sketchEdits on a resumed animation edit so a strict runner cannot send two opposing answers', async () => {
  const slower = {
    ...ball,
    motion: {
      keyframes: [
        { time: 2, y: 120 },
        { time: 4, y: 0 },
      ],
    },
  };
  const patch = { ...page, sketchEdits: { put: [slower], remove: [] } };
  const result = await ask(
    {
      agent: 'codex',
      prompt: 'Make the animation twice as long',
      board: { ...board, drawings: [falling] },
    },
    patch,
  );
  const schema = JSON.parse(result.schema!);
  expect(schema.properties).not.toHaveProperty('drawings');
  expect(schema.properties.sketchEdits.properties.put.items.$ref).toBe('#/$defs/drawing');
  expect(schema.$defs.drawing.properties.motion.properties.keyframes.maxItems).toBe(32);
  expect(result.requests[0]!.session?.resumeSystem).toContain('omit the top-level drawings');
  expect(result).toMatchObject({ status: 409, body: { candidate: { drawings: [slower] } } });
  const both = { ...patch, drawings: [falling] };
  const refused = await ask(
    {
      agent: 'codex',
      prompt: 'Make the animation twice as long',
      board: { ...board, drawings: [falling] },
    },
    both,
    both,
  );
  expect(refused.status).toBe(502);
  expect(refused.requests).toHaveLength(2);
});
