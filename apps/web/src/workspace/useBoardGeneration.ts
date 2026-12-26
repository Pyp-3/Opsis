import { apiFetch as fetch } from '../app-url';
import {
  BoardTurnSchema,
  graphForTurn,
  ModelAnswerSchema,
  BoardDocumentSchema,
  createEmptyBoard,
  type ModelScene,
  ReportedUsageSchema,
  applyFocusEdits,
  type BoardTurn,
  type ChatFocus,
  type ChatPriority,
  type ConversationMessage,
  type ReportedUsage,
} from '@opsis/schema';
import { recordReportedUsage } from './reported-usage';
import { useEffect, useRef, useState, useCallback } from 'react';
import {
  hasModel,
  BoardGraphSchema,
  AnswerPagesSchema,
  boardChanges,
  terminalExampleFor,
  type BoardAgent,
  type BoardAttachment,
  type BoardDocument,
} from '@opsis/schema';
import { layoutBoard, withoutIllustrations } from './model';
import type { Review } from './model3d/ModelReview';
import type { ModelPreferences } from './model-settings';
import {
  agentResponse,
  applyProgress,
  startActivity,
  STREAM_ACCEPT,
  type AgentActivity,
} from './agentActivity';

export function useBoardGeneration(commit: (board: BoardDocument) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [activity, setActivity] = useState<AgentActivity>(startActivity);
  const [review, setReview] = useState<{
    model?: Review;
    rollback?: (() => void) | undefined;
    candidate: BoardDocument;
    before: BoardDocument;
    changes: string[];
    place?: ((board: BoardDocument, morePages: BoardDocument[]) => void) | undefined;
  } | null>(null);
  const discard = useCallback(() => setReview(null), []);
  const request = useRef<AbortController | null>(null);
  const responseText = useRef('');
  /** The chat parts of the latest answer: the agent's reply and its updated notes. */
  const turn = useRef<BoardTurn | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  async function generate(
    text: string,
    agent: BoardAgent,
    preferences: ModelPreferences,
    previous: BoardDocument | null,
    selected: string | null,
    attachments: BoardAttachment[] = [],
    chat: {
      boardId: string;
      rollback?: () => void;
      isCurrent: () => boolean;
      conversation?: ConversationMessage[];
      memory?: string | undefined;
      thread?: string;
      focus?: ChatFocus | undefined;
      priority?: ChatPriority;
      /**
       * Where the result goes, decided when the request starts: the page it was asked from, or
       * a new page. Defaults to `commit`.
       */
      place?: ((board: BoardDocument, morePages: BoardDocument[]) => void) | undefined;
      /** The answer goes on new pages, and may hold several. */
      newPages?: boolean;
      /**
       * The whole board and the page asked from, on boards with several pages, so the agent
       * gets the page index and the pages mentioned with `@page`, and may read others.
       */
      pages?: { document: BoardDocument; current: string; mentions: string[] } | undefined;
      /** The thread was compacted: its CLI starts a new session from the notes. */
      freshSession?: boolean;
    },
  ) {
    const place = chat.place ?? ((board: BoardDocument) => commit(board));
    const conversation = chat.conversation ?? [];
    if (request.current || review) return false;
    const usages: ReportedUsage[] = [];
    let called = false;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    responseText.current = '';
    turn.current = null;
    setElapsed(0);
    setActivity(startActivity());
    try {
      const example = terminalExampleFor(text, previous, attachments.length > 0);
      if (example) {
        setActivity((current) => ({ ...current, phase: 'arranging' }));
        const candidate = await layoutBoard(
          BoardGraphSchema.parse(example),
          agent,
          previous ?? undefined,
          document.querySelector('.blueprint')?.clientWidth || 900,
        );
        if (controller.signal.aborted || !chat.isCurrent()) return false;
        place(candidate, []);
        responseText.current = `${candidate.title}\n${candidate.description}`;
        return 'applied' as const;
      }
      const modelBase: ModelScene = previous?.model3d ?? { version: 1, parts: [] };
      called = true;
      const response = await fetch('/v1/boards/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: STREAM_ACCEPT },
        signal: controller.signal,
        body: JSON.stringify({
          prompt: text,
          modelBase,
          ...(conversation.length ? { conversation: conversation.slice(-12) } : {}),
          ...(chat.memory ? { memory: chat.memory } : {}),
          ...(chat.thread ? { thread: chat.thread } : {}),
          ...(chat.focus && previous ? { focus: chat.focus } : {}),
          ...(chat.priority ? { priority: chat.priority } : {}),
          agent,
          ...(agent !== 'demo' ? { settings: preferences[agent] } : {}),
          ...(previous ? { board: withoutIllustrations(previous) } : {}),
          ...(selected ? { selectedId: selected } : {}),
          ...(attachments.length ? { attachments } : {}),
          ...(chat.newPages ? { newPages: true } : {}),
          ...(chat.pages
            ? {
                pages: {
                  document: chat.pages.document,
                  current: chat.pages.current,
                  ...(chat.pages.mentions.length ? { mentions: chat.pages.mentions } : {}),
                },
              }
            : {}),
          ...(chat.freshSession ? { freshSession: true } : {}),
        }),
      });
      const {
        ok,
        status,
        body: payload,
      } = await agentResponse(response, (progress) => {
        if (progress.type === 'usage') {
          const parsed = ReportedUsageSchema.safeParse(progress.usage);
          if (parsed.success) usages.push(parsed.data);
        }
        if (!controller.signal.aborted && chat.isCurrent())
          setActivity((current) => applyProgress(current, progress));
      });
      const needsReview = status === 409 && previous && payload.candidate;
      if (!ok && !needsReview)
        throw new Error((payload.message as string) ?? 'Could not generate a diagram.');
      setActivity((current) => ({ ...current, phase: 'arranging' }));
      if (ok && payload.modelProposal) {
        if (controller.signal.aborted || !chat.isCurrent()) return false;
        const answer = ModelAnswerSchema.parse(payload);
        const before = previous ?? createEmptyBoard(answer.title, agent);
        const empty = !before.nodes.length && !before.drawings?.length && !hasModel(before.model3d);
        const candidate = BoardDocumentSchema.parse({
          ...before,
          ...(empty ? { title: answer.title, description: answer.description, agent } : {}),
          model3d: answer.modelProposal.scene,
        });
        turn.current = answer.turn;
        responseText.current = answer.modelProposal.reply + '\nReview the 3D model on Canvas.';
        setReview({
          before,
          candidate,
          changes: [],
          place: chat.place,
          rollback: chat.rollback,
          model: { ...answer.modelProposal, base: modelBase, prompt: text },
        });
        return 'model-review' as const;
      }
      // The chat parts travel beside the diagram.
      const answer = {
        ...((needsReview ? payload.candidate : payload) as Record<string, unknown>),
      };
      const parsedTurn = BoardTurnSchema.safeParse(payload.turn ?? answer.turn);
      const extra = chat.newPages ? AnswerPagesSchema.safeParse(answer.morePages ?? []) : null;
      delete answer.turn;
      delete answer.morePages;
      const graph = graphForTurn(
        answer,
        chat.focus?.drawings.length && parsedTurn.success ? parsedTurn.data.focusEdits : undefined,
      );
      const width = document.querySelector('.blueprint')?.clientWidth || 900;
      const laidOut = await layoutBoard(graph, agent, previous ?? undefined, width);
      // Each further page is laid out like a new diagram of its own.
      const morePages = extra?.success
        ? await Promise.all(extra.data.map((page) => layoutBoard(page, agent, undefined, width)))
        : [];
      if (controller.signal.aborted || !chat.isCurrent()) return false;
      turn.current = parsedTurn.success ? parsedTurn.data : null;
      // Edits to the reader's focused drawings always go through review.
      const focusIds = new Set((chat.focus?.drawings ?? []).map((drawing) => drawing.id));
      const focusEdits = turn.current?.focusEdits;
      const candidate = applyFocusEdits(
        laidOut,
        focusIds,
        focusEdits,
        new Set(laidOut.nodes.map((node) => node.id)),
      );
      const editsFocus =
        !!focusEdits && (focusEdits.update.length > 0 || focusEdits.remove.length > 0);
      const reviewing =
        !!previous &&
        (previous.nodes.length > 0 ||
          !!previous.drawings?.length ||
          hasModel(previous.model3d) ||
          editsFocus);
      // The agent's own reply when it gave one, then where to find the result.
      const destination = reviewing
        ? 'A proposal is ready for review on Canvas.'
        : morePages.length
          ? `${morePages.length + 1} new pages are ready on Canvas.`
          : candidate.drawings?.some((mark) => mark.motion)
            ? 'Your animation is ready. Open Canvas and choose Play the process.'
            : candidate.nodes.length
              ? 'The diagram is ready on Canvas.'
              : 'The drawing is ready on Canvas.';
      responseText.current = `${turn.current?.reply ?? `${candidate.title}\n${candidate.description}`}\n${destination}`;
      if (reviewing && previous) {
        const changes = boardChanges(previous, candidate);
        for (const node of graph.nodes) {
          if (!previous.nodes.some((item) => item.id === node.id))
            changes.push(`Add concept: ${node.label}`);
        }
        for (const edge of graph.edges) {
          if (!previous.edges.some((item) => item.id === edge.id))
            changes.push(`Add connection: ${edge.label || edge.id}`);
        }
        setReview({ candidate, before: previous, changes, place: chat.place });
        return 'review' as const;
      }
      place(candidate, morePages);
      return 'applied' as const;
    } catch (e) {
      if (!controller.signal.aborted && chat.isCurrent())
        setError(e instanceof Error ? e.message : 'Could not connect to the agent.');
      return false;
    } finally {
      if (called && agent !== 'demo')
        recordReportedUsage(agent, preferences[agent], usages, 'diagram', chat.boardId);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }
  const cancel = () => {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  };
  return {
    busy,
    setBusy,
    error,
    setError,
    elapsed,
    activity,
    review,
    generate,
    responseText,
    turn,
    cancel,
    discard,
    apply: (accepted: BoardDocument) => {
      if (review) {
        if (review.place) review.place(accepted, []);
        else commit(accepted);
        setReview(null);
      }
    },
  };
}
