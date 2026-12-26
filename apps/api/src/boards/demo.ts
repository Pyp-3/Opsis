import { exampleTown } from './town-example.js';
import {
  proposeModel,
  type BoardRequest,
  type BoardTurn,
  type FocusEdits,
  type AgentDrawing,
  type SketchEdits,
  type BoardGraph,
  type BoardDocument,
  BoardGraphSchema,
  graphForTurn,
  EMAIL_DEMO,
  DNS_DEMO,
  FocusEditsSchema,
  boundChatMemory,
  applySketchEdits,
} from '@opsis/schema';
import { exampleEdits, mechanismExample } from './model-examples.js';
import { drawingMotionFor } from './drawing-motion.js';
import { outcome, type AgentWork } from './transport.js';

/**
 * The demo's answer to "sketch the mail servers": the same diagram with a small agent sketch, a
 * dashed zone around the sending server, its label and a dimension, so drawing from chat can be
 * tried and tested without an agent.
 */
function emailDemoSketch(board: BoardDocument): BoardGraph {
  return {
    title: board.title,
    description: board.description,
    nodes: [...board.nodes],
    edges: [...board.edges],
    suggestions: board.suggestions ?? [],
    drawings: [
      {
        id: 'provider-zone',
        shape: 'rect',
        anchorId: 'outgoing',
        x: -24,
        y: -24,
        width: 272,
        height: 168,
        ink: 'sky',
        line: 'dashed',
        strokeWidth: 2,
        fill: true,
      },
      {
        id: 'provider-label',
        shape: 'text',
        anchorId: 'outgoing',
        x: -20,
        y: -48,
        text: 'Your provider’s data centre',
        fontSize: 14,
        ink: 'sky',
        line: 'solid',
        strokeWidth: 2,
      },
      {
        id: 'zone-width',
        shape: 'dimension',
        anchorId: 'outgoing',
        points: [
          [-24, 168],
          [248, 168],
        ],
        ink: 'ink',
        line: 'solid',
        strokeWidth: 1,
      },
    ],
  };
}

/**
 * The demo's answer to "widen the zone" on its own sketch: two edits rather than the whole sketch,
 * a wider zone and a new note, so sketch edits and their review can be tried without an agent.
 */
function demoSketchEdits(sketch: readonly AgentDrawing[]): SketchEdits {
  const zone = sketch.find((drawing) => drawing.id === 'provider-zone')!;
  return {
    put: [
      { ...zone, width: (zone.width ?? 272) + 96 },
      {
        id: 'zone-note',
        shape: 'text',
        anchorId: 'outgoing',
        x: (zone.x ?? -24) + (zone.width ?? 272) + 96 - 8,
        y: -48,
        text: 'Room for the outgoing queue',
        fontSize: 12,
        align: 'end',
        ink: 'sky',
        line: 'solid',
        strokeWidth: 2,
      },
    ],
    remove: [],
  };
}

/**
 * Sends the demo's drawings one at a time, as a real agent's sketch streams in, so the canvas's
 * provisional drawing can be seen and tested without an agent.
 */
async function streamDemoDrawings(
  drawings: readonly AgentDrawing[],
  { progress, signal, pause }: Parameters<AgentWork>[0],
) {
  const wait = pause ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  progress({ type: 'phase', phase: 'drafting' });
  for (const drawing of drawings) {
    await wait(300);
    if (signal.aborted) throw new Error('Cancelled');
    progress({ type: 'drawing', drawing });
  }
}

/** The demo's notes: the reader's requests, newest last. */
function demoTurn(input: BoardRequest, reply: string, focusEdits?: FocusEdits): BoardTurn {
  return {
    reply,
    memory: boundChatMemory(
      [input.memory ?? '', `Reader asked: ${input.prompt.split('\n')[0]!.slice(0, 160)}`]
        .filter(Boolean)
        .join('\n'),
    ),
    ...(focusEdits ? { focusEdits } : {}),
  };
}

/**
 * The demo's answer to "dash the selected drawings": restyles the focused drawings it can, so
 * drawing focus and its review can be tried without an agent.
 */
function demoFocusEdits(input: BoardRequest): FocusEdits | null {
  const edits = FocusEditsSchema.safeParse({
    update: (input.focus?.drawings ?? [])
      .filter((drawing) => (drawing.points?.length ?? 0) <= 120)
      .map((drawing) => ({ ...drawing, ink: 'coral', line: 'dashed' })),
    remove: [],
  });
  return edits.success && edits.data.update.length ? edits.data : null;
}

function bouncingBall(sketch: readonly AgentDrawing[]): AgentDrawing[] {
  // A parabola on either side of the impact. The ball's lower edge reaches
  // the floor at one second, with constant horizontal velocity throughout.
  const keyframes = Array.from({ length: 17 }, (_, i) => {
    const time = i / 8;
    return { time, x: 180 * time, y: 160 * Math.min(time, 2 - time) ** 2 };
  });
  const ids = new Set(sketch.map((item) => item.id));
  let suffix = '';
  for (let i = 2; ids.has('ball' + suffix) || ids.has('floor' + suffix); i++) suffix = '-' + i;
  return [
    {
      id: 'floor' + suffix,
      shape: 'line',
      points: [
        [-240, 92],
        [240, 92],
      ],
      ink: 'sky',
      strokeWidth: 3,
      line: 'solid',
    },
    {
      id: 'ball' + suffix,
      shape: 'ellipse',
      x: -204,
      y: -116,
      width: 48,
      height: 48,
      ink: 'gold',
      fill: true,
      fillInk: 'coral',
      fillOpacity: 1,
      strokeWidth: 3,
      line: 'solid',
      motion: { keyframes },
    },
  ];
}

/** Retiming keeps the shapes and their complete paths, including any custom pivots. */
function slowerDrawing(drawing: AgentDrawing): AgentDrawing[] {
  const { motion } = drawing;
  if (!motion) return [];
  const keyframes = motion.keyframes.map((frame) => ({ ...frame, time: frame.time * 2 }));
  return [{ ...drawing, motion: { ...motion, keyframes } }];
}

async function demoAnimation(input: BoardRequest, context: Parameters<AgentWork>[0]) {
  const { board, focus, prompt } = input;
  const sketch = board?.drawings ?? [];
  const slow = /\b(?:slower|slow down|half speed)\b/i.test(prompt);
  const put = slow
    ? sketch.filter((d) => !focus || focus.sketchIds?.includes(d.id)).flatMap(slowerDrawing)
    : /\bball\b/i.test(prompt) && /\bbounc(?:e|es|ing)\b/i.test(prompt)
      ? bouncingBall(sketch)
      : [];
  const update = slow ? (focus?.drawings ?? []).flatMap(slowerDrawing) : [];
  if (!put.length && !update.length) return;
  const edits = FocusEditsSchema.safeParse({ update, remove: [] });
  const result = applySketchEdits(sketch, { put, remove: [] });
  if (!result.drawings) return outcome(400, { message: result.problems.join(' ') });
  if (!edits.success || put.some((d) => d.motion?.keyframes.some((frame) => frame.time > 120)))
    return outcome(400, {
      message:
        'Cannot slow this selection. Animations must fit within 120 seconds and focused strokes within 120 points.',
    });
  const focusEdits = update.length ? edits.data : undefined;
  const graph = graphForTurn(
    {
      title: board?.title ?? 'Bouncing ball',
      description: board?.description ?? 'A ball bounces once, tracing two parabolic arcs.',
      nodes: board?.nodes ?? [],
      edges: board?.edges ?? [],
      narration: board?.narration,
      suggestions: ['Make the animation slower'],
      ...(put.length ? { drawings: result.drawings } : {}),
    },
    focusEdits,
  );
  if (!slow) await streamDemoDrawings(put, context);
  const reply = slow
    ? 'I doubled the time between poses and kept the path unchanged.'
    : 'Choose Play the process to see the ball hit the floor after one second and rise again.';
  return outcome(200, { ...graph, turn: demoTurn(input, reply, focusEdits) });
}

export async function demoBoard(input: BoardRequest, context: Parameters<AgentWork>[0]) {
  if (drawingMotionFor(input) === 'required') {
    const animation = await demoAnimation(input, context);
    if (animation) return animation;
  }
  const town = input.modelBase && exampleTown(input.prompt, input.modelBase);
  const name = town
    ? 'Miniature town'
    : input.modelBase && mechanismExample(input.prompt, input.modelBase);
  if (input.modelBase && name) {
    try {
      const modelProposal = proposeModel(
        input.modelBase,
        town ?? exampleEdits(input.prompt, { scene: input.modelBase }),
      );
      return outcome(200, {
        title: name,
        description: {
          'Miniature town': 'A procedural grid of streets and buildings.',
          'Hinged bracket': 'A plate with a bore pivots on its left edge.',
          'Drop test': 'A steel cube falling toward a pine pad.',
          'Bounce test': 'A steel cube meets a pine pad with impact response.',
          Cantilever: 'An aluminum beam with a fixed left end and a load at its tip.',
          Physics: 'Loads and contacts on the current model.',
        }[name],
        modelProposal,
        turn: demoTurn(input, modelProposal.reply),
      });
    } catch {
      return outcome(400, {
        message: town
          ? 'Check the town settings. Use 1–64 rows and columns, up to 256 cars and 16 packets per tick.'
          : 'Could not prepare this model.',
      });
    }
  }
  const focusEdits =
    input.board && /dash|highlight/i.test(input.prompt) ? demoFocusEdits(input) : null;
  // The app reviews follow-ups itself, so the demo always answers directly.
  const demoAnswer = (graph: BoardGraph, turn: BoardTurn) => outcome(200, { ...graph, turn });
  if (input.board && focusEdits)
    return demoAnswer(
      graphForTurn(
        {
          title: input.board.title,
          description: input.board.description,
          nodes: input.board.nodes,
          edges: input.board.edges,
          suggestions: input.board.suggestions ?? [],
        },
        focusEdits,
      ),
      demoTurn(
        input,
        focusEdits.update.length === 1
          ? 'I dashed the drawing you selected in coral, so it reads as proposed work.'
          : `I dashed the ${focusEdits.update.length} drawings you selected in coral, so they read as proposed work.`,
        focusEdits,
      ),
    );
  // A two-page answer: the email journey, then the DNS lookup it starts with.
  if (input.newPages && /email|mail/i.test(input.prompt) && /dns|domain/i.test(input.prompt))
    return outcome(200, {
      ...EMAIL_DEMO,
      turn: demoTurn(
        input,
        'I put the email journey on one page and the DNS lookup it relies on on the next.',
      ),
      morePages: [DNS_DEMO],
    });
  if (!input.board && /dns|domain/i.test(input.prompt))
    return demoAnswer(DNS_DEMO, demoTurn(input, 'Here is how a DNS lookup travels.'));
  if (!input.board && /email|mail/i.test(input.prompt))
    return demoAnswer(EMAIL_DEMO, demoTurn(input, 'Here is how an email reaches its reader.'));
  if (
    input.board?.nodes.some((node) => node.id === 'outgoing') &&
    /fail|bounce|retry/i.test(input.prompt)
  ) {
    const graph: BoardGraph = {
      title: input.board.title,
      description: input.board.description,
      nodes: [...input.board.nodes],
      edges: [...input.board.edges],
      suggestions: [],
    };
    if (!graph.nodes.some((node) => node.id === 'failure')) {
      graph.nodes.push({
        id: 'failure',
        label: 'Delivery failed',
        icon: 'alert',
        kind: 'decision',
        summary: 'Retry or notify the sender.',
        explanation:
          'A temporary SMTP error usually queues the message for another attempt. A permanent rejection, or retries that expire, can produce a delivery status notification for the sender. A spam-folder placement is different from a delivery failure.',
        narration:
          'Sometimes delivery fails, and the sending server has to decide what to do next.',
      });
      graph.edges.push(
        {
          id: 'failed',
          source: 'outgoing',
          target: 'failure',
          label: 'Rejected / unavailable',
          narration:
            'If the receiving server rejects the message or can’t be reached, the attempt fails.',
        },
        {
          id: 'retry',
          source: 'failure',
          target: 'outgoing',
          label: 'Temporary: retry',
          kind: 'retry',
          narration:
            'For a temporary problem, the sending server queues the message and tries again later.',
        },
      );
    }
    return demoAnswer(
      BoardGraphSchema.parse(graph),
      demoTurn(input, 'I added what happens when delivery fails, with its retry.'),
    );
  }
  const sketch = (input.board?.drawings ?? []) as AgentDrawing[];
  if (
    input.board &&
    sketch.some((drawing) => drawing.id === 'provider-zone') &&
    /widen/i.test(input.prompt)
  ) {
    const edited = applySketchEdits(sketch, demoSketchEdits(sketch));
    await streamDemoDrawings(demoSketchEdits(sketch).put, context);
    return demoAnswer(
      BoardGraphSchema.parse({ ...emailDemoSketch(input.board), drawings: edited.drawings }),
      demoTurn(
        input,
        'I widened the data centre and noted the receiving side, as two small edits.',
      ),
    );
  }
  if (
    input.board?.nodes.some((node) => node.id === 'outgoing') &&
    /sketch|draw|plan|layout/i.test(input.prompt)
  ) {
    const graph = BoardGraphSchema.parse(emailDemoSketch(input.board));
    await streamDemoDrawings(graph.drawings ?? [], context);
    return demoAnswer(
      graph,
      demoTurn(input, 'I sketched the provider’s data centre around the sending server.'),
    );
  }
  return outcome(400, {
    message:
      'Try “Animate a 2D bouncing ball”, an email journey with failure or server sketches, or a DNS lookup. Select Claude or Codex for other requests.',
  });
}
