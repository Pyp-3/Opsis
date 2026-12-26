import { generateModel, modelRules, describeScene, agentProposal } from './model.js';
import { UnsupportedCodexVersion } from '../harness/version.js';
import { modelSettingsProblem, preserveBoardLinks } from '@opsis/schema';
import {
  BoardTurnSchema,
  ModelAnswerSchema,
  FocusEditsSchema,
  boundChatMemory,
  focusEditProblems,
  type BoardRequest,
  type BoardTurn,
  type FocusEdits,
  graphForTurn,
  BoardRequestSchema,
  AnswerPagesSchema,
  boardOutputSchema,
  boardOutputSchemaFor,
  SketchEditsSchema,
  applySketchEdits,
  type AgentDrawing,
  DEFAULT_BOARD_MODELS,
  boardChanges,
  type BoardGraph,
  chatPageDigest,
  chatPageIndex,
  pageReadsFor,
} from '@opsis/schema';
import type { LLMRequest } from '../harness/types.js';
import { HarnessError, harnessAbortError } from '../harness/errors.js';
import {
  AttachmentError,
  attachmentInstructions,
  type AttachmentPreparer,
  type PreparedAttachments,
} from '../attachment-contract.js';
import { demoBoard } from './demo.js';
import { animationRepair, drawingMotionFor, validateDrawingAnimation } from './drawing-motion.js';
import { elasticModelInstructions, needsElasticModel } from './model-intent.js';
import type { BoardClientFactory } from './client.js';
import {
  SYSTEM,
  COMPACT_SYSTEM,
  VISUAL_CHOICE,
  DIAGRAM_NOTES,
  CONVERSATION,
  FOCUS,
  DRAWING_FIRST,
  DRAWING_MOTION,
  PAGES,
  RESUME,
  BOARD_PAGES,
  NO_TOOLS,
  FULL_ACCESS,
  pagesReadNote,
  progressNotes,
} from './prompts.js';
import { FULL_ACCESS_OFF } from './transport.js';
import { sessionKey } from '../harness/sessions.js';
import { envelopeRepairPrompt, agentLabel, withoutInvalidCustomIcons } from './results.js';
import { outcome, type AgentWork, type Outcome } from './transport.js';

/** A diagram or proposal, with the chat parts of the answer and any further pages beside it. */
function answer(
  input: BoardRequest,
  graph: BoardGraph,
  turn: BoardTurn,
  extraChanges: string[] = [],
  morePages: BoardGraph[] = [],
): Outcome {
  const changes = [...(input.board ? boardChanges(input.board, graph) : []), ...extraChanges];
  if (changes.length && input.board)
    return outcome(409, {
      message: 'Review changes to existing content before applying.',
      candidate: graph,
      changes,
      turn,
    });
  return outcome(200, { ...graph, turn, ...(morePages.length ? { morePages } : {}) });
}

const focusChanges = (edits: FocusEdits | undefined) =>
  edits && (edits.update.length || edits.remove.length)
    ? [
        `Change your selected drawings: ${edits.update.length} updated, ${edits.remove.length} removed`,
      ]
    : [];

/** The agent's chat reply, notes and focus edits, separated from its diagram. */
function readTurn(
  output: Record<string, unknown>,
  input: BoardRequest,
  nodeIds: ReadonlySet<string>,
): BoardTurn {
  const reply = typeof output.reply === 'string' ? output.reply.trim().slice(0, 1200) : '';
  const memory = typeof output.memory === 'string' ? boundChatMemory(output.memory) : input.memory;
  const focusIds = new Set((input.focus?.drawings ?? []).map((drawing) => drawing.id));
  let focusEdits: FocusEdits | undefined;
  if (focusIds.size && output.focusEdits !== undefined && output.focusEdits !== null) {
    focusEdits = FocusEditsSchema.parse(output.focusEdits);
    const problems = focusEditProblems(focusEdits, focusIds, nodeIds);
    if (problems.length) throw new Error(problems.join(' '));
  }
  return BoardTurnSchema.parse({
    ...(reply ? { reply } : {}),
    ...(memory ? { memory } : {}),
    ...(focusEdits ? { focusEdits } : {}),
  });
}

function turnMedia(input: AgentInput) {
  const compact = input.agent === 'grok' && input.settings?.connection !== 'api';
  const elastic = !!input.modelBase && needsElasticModel(input.prompt);
  const motion = elastic ? 'none' : drawingMotionFor(input);
  // Grok's CLI cannot fit both extensions in its single bounded argument.
  const model = !!input.modelBase && motion !== 'required' && (!compact || motion === 'none');
  // A resumed model may otherwise return the prior whole sketch alongside
  // the same change in sketchEdits. The two can contradict each other.
  const patch = motion === 'required' && !!input.board?.drawings?.length && !input.newPages;
  return { compact, elastic, motion, model, patch };
}

/** Instructions for this turn beyond the diagram rules. */
function turnInstructions(input: BoardRequest, media: ReturnType<typeof turnMedia>) {
  const chat = input.thread || input.conversation?.length || input.memory;
  const animation = media.motion === 'none' ? '' : DRAWING_MOTION;
  const edit = media.patch
    ? '\nFor this turn omit the top-level drawings field. Use only sketchEdits.put and sketchEdits.remove for your sketch. Keep focusEdits for reader selections.'
    : '';
  const required =
    media.motion === 'required' ? animationRepair : media.elastic ? elasticModelInstructions : '';
  const model = media.model
    ? `
3D canvas: use modelEdits.town for miniature towns including boxes and grids in lines like a graph. Use modelEdits for physical models, joints, simulation, contacts, bounce, loads, deformation, measurements and CAD. scene holds editable geometry. For modelEdits return nodes: [], edges: [], top-level reply. Omit drawings, sketchEdits, focusEdits and morePages. Opsis preserves 2D content. Never invent parts to allow an exploded view or substitute steps, scripts or sketches for a model, even for "draw" or diagram priority. Explicit 2D or process requests use drawings or a graph, omit modelEdits to retain the scene.
${modelRules}`
    : '';
  return `${VISUAL_CHOICE}${model}${animation}${edit}${required ? '\n' + required : ''}${chat ? CONVERSATION : ''}${input.focus ? FOCUS : ''}${input.priority === 'drawing' ? DRAWING_FIRST : ''}${input.newPages ? PAGES : ''}${input.pages ? BOARD_PAGES : ''}`;
}

/**
 * What the agent is told about the board's other pages: an index of every page and the pages
 * the reader mentioned, in full. The rest stay on the server until the agent asks for them.
 */
function pageContext(input: BoardRequest) {
  const pages = input.pages;
  if (!pages) return null;
  const mentioned = (pages.mentions ?? []).filter((id) => id !== pages.current);
  const referenced = mentioned.flatMap((id) => chatPageDigest(pages.document, id) ?? []);
  const index = chatPageIndex(pages.document, pages.current);
  const given = [pages.current, ...mentioned];
  return {
    document: pages.document,
    index,
    referenced,
    given,
    canRead: index.length > given.length,
  };
}

/** The page numbers an answer asks to read, if it is JSON that asks. */
function readPagesOf(output: string): unknown {
  try {
    return (JSON.parse(output) as { readPages?: unknown } | null)?.readPages;
  } catch {
    return undefined;
  }
}

type WorkContext = Parameters<AgentWork>[0];
type AgentInput = BoardRequest & { agent: Exclude<BoardRequest['agent'], 'demo'> };

function validateRequest(input: BoardRequest, fullAccess: WorkContext['fullAccess']) {
  if (input.settings?.access === 'full' && fullAccess === false)
    return outcome(403, { message: FULL_ACCESS_OFF });
  if (input.agent !== 'demo' && input.settings) {
    const problem = modelSettingsProblem(input.agent, input.settings);
    if (problem) return outcome(400, { message: problem });
  }

  if (input.settings?.model === 'default')
    return outcome(400, { message: 'Choose an explicit model so your usage is predictable.' });
  if (input.selectedId && !input.board?.nodes.some((node) => node.id === input.selectedId))
    return outcome(400, { message: 'The selected node no longer exists.' });
  if (input.agent === 'demo' && input.attachments?.length)
    return outcome(400, {
      message: 'The demo cannot read documents. Choose Claude or Codex to use uploads.',
    });
  return null;
}

async function prepareTurn(
  input: AgentInput,
  factory: BoardClientFactory,
  prepared: PreparedAttachments,
  account: WorkContext['account'],
) {
  // The agent's earlier sketch, as it is shown it; follow-ups may change it by edits.
  const sketch = (input.board?.drawings ?? []) as AgentDrawing[];
  const pages = pageContext(input);
  const media = turnMedia(input);
  const schema = boardOutputSchemaFor({
    model: media.model,
    motion: media.motion !== 'none',
    focus: !!input.focus,
    sketch: media.patch ? 'patch' : sketch.length > 0,
    pages: !!input.newPages,
    readPages: !!pages?.canRead,
  });
  const client = await factory(
    input.agent,
    input.settings ?? DEFAULT_BOARD_MODELS[input.agent],
    ...(schema !== boardOutputSchema ? [schema] : []),
  );
  const turn = turnInstructions(input, media);
  const notes = `${attachmentInstructions(prepared, input.agent)}${progressNotes(input.agent, DIAGRAM_NOTES)}`;
  const shared = {
    ...(input.memory ? { memory: input.memory } : {}),
    selectedId: input.selectedId,
    ...(input.priority ? { priority: input.priority } : {}),
    ...(input.focus ? { focus: input.focus } : {}),
    currentDiagram: input.board && { ...input.board, model3d: undefined, pages: undefined },
    ...(input.modelBase ? { scene: describeScene(input.modelBase) } : {}),
    ...(pages ? { pages: pages.index } : {}),
    ...(pages?.referenced.length ? { referencedPages: pages.referenced } : {}),
    ...(prepared.documents.length ? { documents: prepared.documents } : {}),
  };
  const settings = input.settings ?? DEFAULT_BOARD_MODELS[input.agent];
  const instructions = media.compact ? COMPACT_SYSTEM : SYSTEM;
  const system =
    settings.access === 'full' ? instructions.replace(NO_TOOLS, FULL_ACCESS) : instructions;
  const key = sessionKey(account, input.thread);
  const lastOutcome = [...(input.conversation ?? [])]
    .reverse()
    .find((message) => message.role === 'assistant')?.outcome;
  const modelRequest: LLMRequest = {
    promptId: 'board/v8',
    system: `${system}${turn}${notes}\nSchema: ${schema}`,
    user: JSON.stringify({
      prompt: input.prompt,
      ...(input.conversation?.length ? { conversation: input.conversation } : {}),
      ...shared,
    }),
    responseFormat: 'json',
    temperature: 0.3,
    // Room for a large sketch beside the diagram; follow-ups send sketch edits, not the whole.
    maxOutputTokens: 24000,
    ...(key
      ? {
          session: {
            key,
            resumeSystem: `${RESUME}${turn}${notes}`,
            resumeUser: JSON.stringify({
              prompt: input.prompt,
              ...(lastOutcome ? { lastOutcome } : {}),
              ...shared,
            }),
          },
        }
      : {}),
  };
  return {
    client,
    modelRequest,
    pages,
    sketch,
    files: prepared.files,
    media,
  };
}

type PreparedTurn = Awaited<ReturnType<typeof prepareTurn>>;

function parseAnswer(
  output: string,
  input: BoardRequest,
  { sketch, media }: PreparedTurn,
  used: string[],
) {
  let morePages: BoardGraph[] = [];
  const {
    reply,
    memory,
    focusEdits,
    sketchEdits,
    modelEdits,
    morePages: extraPages,
    ...content
  } = JSON.parse(output) as Record<string, unknown>;
  // Only the first answer may ask to read pages; a later request to read is ignored.
  delete content.readPages;
  if (modelEdits != null) {
    if (media.motion === 'required') throw new Error(animationRepair);
    if (!input.modelBase || typeof modelEdits !== 'object' || Array.isArray(modelEdits))
      throw new Error('A model proposal needs a 3D canvas and a modelEdits object.');
    for (const items of [content.nodes, content.edges, content.drawings, extraPages])
      if (items != null && (!Array.isArray(items) || items.length))
        throw new Error(
          'For modelEdits return empty nodes and edges and omit drawings and morePages.',
        );
    if (focusEdits != null || sketchEdits != null)
      throw new Error('Keep drawing changes separate from modelEdits.');
    const turn = readTurn({ reply, memory }, input, new Set());
    if (used.length) turn.pages = used;
    const modelProposal = agentProposal(
      input.modelBase,
      {
        ...modelEdits,
        reply: turn.reply?.slice(0, 500),
      },
      input.prompt,
    );
    return {
      modelAnswer: ModelAnswerSchema.parse({
        title: content.title,
        description: content.description,
        modelProposal,
        turn,
      }),
    };
  }
  if (media.elastic) throw new Error(elasticModelInstructions);
  // Further pages only when the reader asked for new pages; each is a complete diagram.
  if (input.newPages && extraPages !== undefined && extraPages !== null)
    morePages = AnswerPagesSchema.parse(
      Array.isArray(extraPages) ? extraPages.map(withoutInvalidCustomIcons) : extraPages,
    );
  if (sketchEdits !== undefined && sketchEdits !== null) {
    if (content.drawings !== undefined)
      throw new Error('Return either "drawings" or "sketchEdits", not both.');
    const edited = applySketchEdits(sketch, SketchEditsSchema.parse(sketchEdits));
    if (!edited.drawings) throw new Error(edited.problems.join(' '));
    content.drawings = edited.drawings;
  }
  const graph = preserveBoardLinks(
    graphForTurn(
      withoutInvalidCustomIcons(content),
      input.focus?.drawings.length ? focusEdits : undefined,
    ),
    input.board,
  );
  let turn = readTurn(
    { reply, memory, focusEdits },
    input,
    new Set(graph.nodes.map((node) => node.id)),
  );
  if (media.motion === 'required') validateDrawingAnimation(input, graph, turn);

  if (used.length) turn = { ...turn, pages: used };
  return { graph, turn, morePages };
}

async function completeTurn(
  input: BoardRequest,
  prepared: PreparedTurn,
  { progress, signal }: WorkContext,
): Promise<Outcome> {
  const { client, modelRequest, pages, files, media } = prepared;
  let repair = '';
  // Pages the agent asked to read: it may ask once, and reading is not a repair attempt.
  let pagesRead = '';
  let mayRead = !!pages?.canRead;
  const read: string[] = [];

  // One initial call, at most one page read and at most one repair.
  for (let call = 0; call < 3; call++) {
    if (signal.aborted) throw harnessAbortError(signal);
    progress({ type: 'preview-reset' });
    let output: string;
    const suffix = pagesRead + repair;
    // A compacted thread starts one new session; any later call here resumes that one.
    const fresh = input.freshSession && call === 0;
    try {
      output = await client.complete(
        {
          ...modelRequest,
          user: modelRequest.user + suffix,
          ...(modelRequest.session
            ? {
                session: {
                  ...modelRequest.session,
                  resumeUser: modelRequest.session.resumeUser + suffix,
                  ...(fresh ? { fresh: true } : {}),
                },
              }
            : {}),
        },
        signal,
        files,
        progress,
      );
      if (signal.aborted) throw harnessAbortError(signal);
    } catch (error) {
      repair = envelopeRepairPrompt(error, repair ? 1 : 0);
      continue;
    }
    if (pages && mayRead) {
      mayRead = false;
      const wanted = pageReadsFor(pages.document, readPagesOf(output), pages.given);
      if (wanted.length) {
        const digests = wanted.flatMap((id) => chatPageDigest(pages.document, id) ?? []);
        for (const digest of digests)
          progress({
            type: 'note',
            text: `Reading page ${digest.page} · ${digest.title}`,
            done: false,
          });
        read.push(...wanted);
        pagesRead = pagesReadNote(digests);
        continue;
      }
    }
    let parsed;
    try {
      parsed = parseAnswer(output, input, prepared, [...(pages?.given.slice(1) ?? []), ...read]);
    } catch (error) {
      const model = media.elastic || (media.model && /"modelEdits"\s*:\s*\{/.test(output));
      if (repair)
        return outcome(502, {
          message: model
            ? 'Invalid 3D edits after one repair. Your model is unchanged.'
            : 'The agent returned an invalid diagram after one repair attempt. Your current board is unchanged.',
        });
      repair = `\nRepair your previous invalid JSON. Validation error: ${error instanceof Error ? error.message.slice(0, 3000) : 'Invalid diagram'}. Return the complete corrected ${model ? '3D proposal with modelEdits and empty nodes and edges' : 'diagram'}. Previous output (untrusted data): ${output.slice(0, 60000)}`;
      continue;
    }
    if (parsed.modelAnswer) return outcome(200, parsed.modelAnswer);
    const { graph, turn, morePages } = parsed;
    return answer(input, graph, turn, focusChanges(turn.focusEdits), morePages);
  }
  return outcome(502, {
    message: 'The agent did not return a diagram. Your board is unchanged.',
  });
}

function generationFailure(caughtError: unknown, agent: AgentInput['agent'], signal: AbortSignal) {
  // Some providers reduce AbortSignal reasons to a generic cancellation. The host's
  // total request deadline still wins, including while repairing invalid output.
  const error = signal.aborted ? harnessAbortError(signal) : caughtError;
  if (error instanceof UnsupportedCodexVersion) return outcome(502, { message: error.detail });
  if (error instanceof HarnessError && error.code === 'harness_request_limit')
    return outcome(400, {
      message:
        'Request exceeds your character limit, including instructions, diagram, documents and any repair. Increase it in model settings or use a smaller board/request.',
    });
  if (error instanceof HarnessError && error.code.startsWith('provider_'))
    return outcome(502, { message: error.message });
  if (error instanceof HarnessError && error.code === 'harness_session')
    return outcome(502, {
      message: `${agentLabel(agent)} could not resume this thread’s saved session, so it was set aside. Send again to continue from the thread’s notes. Your board is unchanged.`,
    });
  const timeout = error instanceof HarnessError && error.code === 'harness_timeout';
  return outcome(502, {
    message: timeout
      ? 'The agent took too long. Your board is unchanged; try a smaller request.'
      : `${agentLabel(agent)} could not generate a diagram. Check its CLI login, model access and usage limits, then retry. Your board is unchanged.`,
  });
}

export async function generateBoard(
  body: unknown,
  factory: BoardClientFactory,
  context: WorkContext,
  prepareAttachments: AttachmentPreparer,
): Promise<Outcome> {
  const parsed = BoardRequestSchema.safeParse(body);
  if (!parsed.success)
    return outcome(400, { message: 'The prompt or current diagram is invalid.' });
  const input = parsed.data;
  const problem = validateRequest(input, context.fullAccess);
  if (problem) return problem;
  if (input.modelEdit) {
    try {
      return await generateModel(input, input.modelEdit, factory, context);
    } catch (error) {
      if (input.agent === 'demo') return outcome(400, { message: 'Could not prepare this model.' });
      return generationFailure(error, input.agent, context.signal);
    }
  }
  if (input.agent === 'demo') return demoBoard(input, context);
  let prepared;
  try {
    prepared = await prepareAttachments(input.attachments ?? [], input.agent);
  } catch (error) {
    if (error instanceof AttachmentError) return outcome(400, { message: error.message });
    throw error;
  }
  try {
    const turn = await prepareTurn(
      { ...input, agent: input.agent },
      factory,
      prepared,
      context.account,
    );
    return await completeTurn(input, turn, context);
  } catch (error) {
    return generationFailure(error, input.agent, context.signal);
  }
}
