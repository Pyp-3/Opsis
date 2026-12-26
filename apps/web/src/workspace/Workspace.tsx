import { useBoardFavorites } from './BoardFavorites';
import { RecoveryReview } from './RecoveryReview';
import { needsRecoveryReview, type RecoveryEntry } from './board-recovery';
import { CanvasTools, CanvasWelcome } from './CanvasTools';
import { useBoardNavigation } from './useBoardNavigation';
import { prepareAnswerPages } from './prepareAnswerPages';
import { useWorkspaceShortcuts } from './useWorkspaceShortcuts';
import { useCanvasViewport } from './useCanvasViewport';
import { useBoardImport } from './useBoardImport';
import { apiFetch as fetch } from '../app-url';
import { hasModel, PROVIDER_LABELS } from '@opsis/schema';
import { BoardSharing } from './BoardSharing';
import { BoardGroups, GroupBoundaries, GroupsSummary } from './BoardGroups';
import { useRememberedOpen } from './useRememberedOpen';
import { NODE_HEIGHT } from './geometry';
import { BoardHeader } from './BoardHeader';
import { BoardLinks } from './BoardLinks';
import { useBoardDiagram, type PlaybackFocus } from './useBoardDiagram';
import { BoardChat } from './BoardChat';
import { ChatFocusBar } from './ChatFocusBar';
import { WorkspaceTabs, type CanvasTab } from './WorkspaceTabs';
import { InfoBook } from './InfoBook';
import { DOCK_QUERY, useMediaQuery } from './useMediaQuery';
import { useBoardChat } from './useBoardChat';
import { BoardComposer } from './BoardComposer';
import { IconNode, type DiagramNode } from './IconNode';
import { ConceptDetails } from './ConceptDetails';
import { ConnectionDetails } from './ConnectionDetails';
import { DrawingControls, useCanvasDrawing } from './CanvasDrawing';
import { DrawingLayer } from './CanvasDrawingLayer';
import {
  lazy,
  Suspense,
  useMemo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  PanOnScrollMode,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeChange,
} from '@xyflow/react';
import {
  BookOpen,
  FilePlus,
  ChevronUp,
  MessageSquarePlus,
  Copy,
  Eye,
  CircleAlert,
  PanelLeft,
  Play,
  X,
} from 'lucide-react';
import {
  type BoardDocument,
  BoardAgentsSchema,
  BoardModelSettingsSchema,
  patchBoardNode,
  EMAIL_DEMO,
  type BoardGraph,
  MAX_BOARD_PAGES,
  boardPages,
  pageMentions,
  type BoardAgent,
  type BoardAttachment,
  type BoardChatEntry,
  type ChatOutcome,
  type ChatPriority,
  boardReviewChanges,
  chatConversation,
  chatFocusFor,
  chatPriority,
  terminalExampleFor,
  visibleDrawings,
} from '@opsis/schema';
import { useProcessEngine } from './useProcessEngine';
import { useIllustrator } from './useIllustrator';
import { AgentActivity } from './AgentActivityView';
import { layoutBoard, NODE_WIDTH } from './model';
import { connectBoard } from './connections';
import { readModelPreferences } from './model-settings';
import { useBoardHistory } from './useBoardHistory';
import { rememberedPage, rememberPage, useBoardPages } from './useBoardPages';
import { BoardPages } from './BoardPages';
import { restoreLibrary, useBoardLibrary } from './useBoardLibrary';
import { useBoardGeneration } from './useBoardGeneration';
import { GenerationReview } from './GenerationReview';
const ProcessPlayer = lazy(() =>
  import('./ProcessPlayer').then((module) => ({ default: module.ProcessPlayer })),
);
import { applyLook, lookOf } from './canvas-theme';
import { NextSteps, RETURN_PATHS } from './NextSteps';
import { BoardsPage } from './BoardsPage';
import { SearchPage } from './SearchPage';
import { HomePage } from './HomePage';
const ChatModelReview = lazy(() => import('./model3d/ChatModelReview'));
const ModelWorkspace = lazy(() =>
  import('./model3d/ModelWorkspace').then((module) => ({ default: module.ModelWorkspace })),
);
const AccountPage = lazy(() =>
  import('./AccountPage').then((module) => ({ default: module.AccountPage })),
);
import type { User } from '../auth/session';
import { CanvasSettingsPage } from './CanvasSettingsPage';
const SettingsPage = lazy(() =>
  import('./SettingsPage').then((module) => ({ default: module.SettingsPage })),
);
import { navigate, usePath } from '../router';
import type { Beat } from '@opsis/schema';
import { followCanvasStep } from './playback';
import { createDrawingClock } from './drawing-playback';
import { canPlay } from '@opsis/schema';
import { PageModel } from './CanvasModel';
import { AppSidebar, applySavedRailWidth, CLOSE_RAIL, type SidebarMode } from './AppSidebar';
import { RoutedConnection } from './RoutedConnection';
import '@xyflow/react/dist/style.css';
import './workspace.css';

import { useProviderUsage, type ProviderAgent } from './provider-usage';
import { useInstance } from '../instance';
import { isLimitProvider, useProviderLimits } from './useProviderLimits';

const EXPLAIN_KEY = 'opsis:explain';
const hasContent = (board: BoardDocument) =>
  board.nodes.length > 0 || !!board.drawings?.length || hasModel(board.model3d);
const nodeTypes = { concept: IconNode };
const edgeTypes = { routed: RoutedConnection };

type WorkspaceProps = {
  user?: User;
  onSignOut?: () => void;
  /** Why this account's settings could not load; defaults apply meanwhile. */
  settingsError?: string;
};

function BoardWorkspace({
  user,
  onSignOut,
  settingsError,
  initial,
}: WorkspaceProps & { initial: RecoveryEntry }) {
  const boardHistory = useBoardHistory(initial.snapshot);
  const { history, snapshot, replace, begin } = boardHistory;
  // Everything below edits the open page; `pages.document` is the whole board.
  const pages = useBoardPages(boardHistory, rememberedPage(initial.id));
  const { board, boardRef, setBoard, commit, travel, end, pageId, openPage } = pages;
  // On a board with several pages, the heading names the page on screen.
  const pageList = pages.document ? boardPages(pages.document) : [];
  const openPageAt = Math.max(
    0,
    pageList.findIndex((page) => page.id === pageId),
  );
  const openPageTitle = pageList[openPageAt]?.title;
  const openPageName =
    pageList.length > 1
      ? openPageTitle === `Page ${openPageAt + 1}`
        ? openPageTitle
        : `Page ${openPageAt + 1} · ${openPageTitle}`
      : null;
  // Usage is recorded against the board open when a generation starts.
  const usageBoardRef = useRef<string | undefined>(undefined);
  const generation = useBoardGeneration(commit);
  const provider = useProviderUsage();
  const process = useProcessEngine(board);
  const [arranging, setArranging] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const [drawingClock] = useState(createDrawingClock);
  const [playerOpen, setPlayerOpen] = useState(false);
  const illustrator = useIllustrator(boardRef, setBoard, usageBoardRef);
  const favorites = useBoardFavorites();
  const library = useBoardLibrary(
    initial,
    snapshot,
    replace,
    pages.document !== snapshot.board ||
      generation.busy ||
      chatSending ||
      !!generation.review ||
      illustrator.busy ||
      arranging ||
      playerOpen,
  );
  useEffect(() => {
    usageBoardRef.current = library.activeId;
  }, [library.activeId]);
  // A reload returns this tab to the page it was on.
  useEffect(() => rememberPage(library.activeId, pageId), [library.activeId, pageId]);
  const { error, setError, setBusy } = generation;
  useEffect(() => {
    if (settingsError) setError(`${settingsError} Default model settings apply for now.`);
  }, [settingsError, setError]);
  const { cancel: cancelIllustration } = illustrator;
  const { discard: discardReview } = generation;
  // `working`: something is in flight. `busy` also covers viewing someone else's public board,
  // which can be explored and played but not changed.
  const working =
    generation.busy || chatSending || library.switching || !!generation.review || arranging;
  const readOnly = library.access === 'viewer';
  const busy = working || readOnly;
  const saved = library.status;
  const [agent, setAgent] = useState<BoardAgent>(initial.snapshot.board?.agent ?? 'claude');
  const [modelPreferences, setModelPreferences] = useState(readModelPreferences);
  const serverExecutables = useInstance()?.accountExecutablePaths === false;
  const limits = useProviderLimits(
    isLimitProvider(agent) &&
      modelPreferences[agent].connection !== 'api' &&
      (serverExecutables || !modelPreferences[agent].executablePath)
      ? agent
      : null,
  );
  const [agents, setAgents] = useState<ReturnType<typeof BoardAgentsSchema.parse>>([]);
  const [connectionError, setConnectionError] = useState('');
  const [prompt, setPrompt] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [viewGroups, setViewGroups] = useState<Record<string, boolean>>({});
  const presentation = useMemo(
    () =>
      board && readOnly
        ? {
            ...board,
            groups: board.groups?.map((group) => ({
              ...group,
              collapsed: viewGroups[group.id] ?? group.collapsed,
            })),
          }
        : board,
    [board, readOnly, viewGroups],
  );
  const path = usePath();
  const page: SidebarMode =
    path === '/boards'
      ? 'boards'
      : path === '/search'
        ? 'search'
        : path === '/account'
          ? 'account'
          : path === '/settings'
            ? 'appearance'
            : path === '/canvas/settings' && board && !readOnly
              ? 'settings'
              : path.startsWith('/canvas')
                ? 'canvas'
                : 'home';
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [canvasTab, setCanvasTabState] = useState<CanvasTab>('canvas');
  // A reply that lands while Chat is out of view marks the Chat tab until it is opened.
  const [chatUnread, setChatUnread] = useState(false);
  const chatVisible = useRef(false);
  const setCanvasTab = useCallback((next: CanvasTab) => {
    setCanvasTabState(next);
    chatVisible.current = next === 'chat';
    if (next === 'chat') setChatUnread(false);
  }, []);
  // Chat is its own tab; on wide screens the reader may dock it beside a live canvas instead.
  // A new key, so the earlier docked-by-default choice does not carry over.
  const [chatDockPreference, setChatDockPreference] = useRememberedOpen('opsis:chat-dock', false);
  const wide = useMediaQuery(DOCK_QUERY);
  const chatLayout = !wide ? 'narrow' : chatDockPreference ? 'docked' : 'full';
  const chatDocked = canvasTab === 'chat' && chatLayout === 'docked';
  const canvasVisible = canvasTab === 'canvas' || chatDocked;
  // The proposal review is portalled to the page; this keeps it clear of the docked chat.
  useEffect(() => {
    document.body.classList.toggle('chat-docked', chatDocked);
    return () => document.body.classList.remove('chat-docked');
  }, [chatDocked]);
  const chat = useBoardChat(library.activeId);
  const clearDiagramSelection = useCallback(() => {
    setSelected(null);
    setSelectedEdge(null);
  }, []);
  const drawing = useCanvasDrawing({
    board,
    boardRef,
    setBoard,
    commit,
    begin,
    end,
    editable: !busy && !playerOpen && page === 'canvas' && canvasVisible,
    onSelect: clearDiagramSelection,
  });
  // The next chat message is about the selected drawings, or those attached to the selected
  // concept. The reader can leave them out, and can switch drawing-first on or off.
  const chatFocus = useMemo(
    () => chatFocusFor(board, { drawingIds: drawing.selectedIds, nodeId: selected }),
    [board, drawing.selectedIds, selected],
  );
  const focusKey = JSON.stringify([drawing.selectedIds, selected]);
  // Leaving a focus out applies to that selection only; selecting something else includes it.
  const [excludedFocus, setExcludedFocus] = useState<string | null>(null);
  const focusExcluded = excludedFocus === focusKey;
  const [priorityOverride, setPriorityOverride] = useState<ChatPriority | null>(null);
  const drawingTool = !['diagram', 'select', 'eraser'].includes(drawing.tool);
  const sentFocus = focusExcluded ? undefined : chatFocus;
  const autoPriority = chatPriority({ prompt, focus: sentFocus, drawingTool });
  const priority = priorityOverride ?? autoPriority.priority;
  /** The thread waiting on the reader's review, so its outcome can be recorded. */
  const reviewThread = useRef<{ thread: BoardChatEntry; boardId: string } | null>(null);
  const settleReview = (outcome: ChatOutcome) => {
    const pending = reviewThread.current;
    reviewThread.current = null;
    if (pending) void chat.settle(pending.thread, outcome, pending.boardId).catch(() => undefined);
  };
  // A board with only drawings is a sketch in progress, not an empty canvas; nor is a new page
  // of a board that has others.
  const showWelcome = (!board || !hasContent(board)) && !pages.document?.pages && !drawing.active;
  const [showIcons, setShowIcons] = useState(false);
  const [railOpen, setRailOpen] = useState(() => window.innerWidth > 760);
  // Whether clicking a concept icon opens its explanation. Off = drawing only.
  const [explain, setExplainState] = useState(() => {
    try {
      return localStorage.getItem(EXPLAIN_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const setExplain = useCallback((next: boolean) => {
    setExplainState(next);
    try {
      localStorage.setItem(EXPLAIN_KEY, String(next));
    } catch {
      // Remembering the choice is a convenience only.
    }
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [attachments, setAttachments] = useState<BoardAttachment[]>([]);
  const [playback, setPlayback] = useState<PlaybackFocus | null>(null);
  const boardImport = useBoardImport(library, working, setError, (document) => {
    commit(document);
    setAgent(document.agent);
    clearDiagramSelection();
  });
  const promptInput = useRef<HTMLTextAreaElement>(null);
  // The composer and canvas tools can be tucked away to give the canvas more room.
  const [composerPreference, setComposerPreference] = useRememberedOpen(
    'opsis:composer-open',
    true,
  );
  const toolsDisclosure = useRememberedOpen('opsis:canvas-tools-open', true);
  const focusAfterOpen = useRef(false);
  useEffect(() => {
    if (!composerPreference || !focusAfterOpen.current) return;
    focusAfterOpen.current = false;
    promptInput.current?.focus();
  }, [composerPreference, canvasTab]);
  const flow = useReactFlow();
  useEffect(() => {
    applySavedRailWidth();
    const close = () => setRailOpen(false);
    window.addEventListener(CLOSE_RAIL, close);
    return () => window.removeEventListener(CLOSE_RAIL, close);
  }, []);
  // The big picture opens with each canvas, tucks itself away once the reader starts working
  // on the canvas, and stays the way the reader last set it until another canvas opens.
  const [headingState, setHeadingState] = useState<{
    boardId: string;
    mode: 'auto' | 'open' | 'closed';
  }>({ boardId: library.activeId, mode: 'auto' });
  const headingMode = headingState.boardId === library.activeId ? headingState.mode : 'auto';
  const modelOnly =
    board && hasModel(board.model3d) && !board.nodes.length && !board.drawings?.length;
  const headingOpen = headingMode === 'open' || (headingMode === 'auto' && !modelOnly);
  const retractHeading = useCallback(() => {
    if (headingMode === 'auto' && boardRef.current && hasContent(boardRef.current))
      setHeadingState({ boardId: library.activeId, mode: 'closed' });
  }, [headingMode, boardRef, library.activeId]);
  const { canvas: lookCanvas, icon: lookIcon } = lookOf(board);
  useEffect(() => {
    applyLook({ canvas: lookCanvas, icon: lookIcon });
  }, [lookCanvas, lookIcon]);

  useEffect(() => {
    // The library can switch externally through board-manager creation/deletion.
    setAgent(boardRef.current?.agent ?? 'claude');
    setViewGroups({});
    setSelected(null);
    setSelectedEdge(null);
    setPlayerOpen(false);
    setPlayback(null);
    cancelIllustration();
    discardReview();
  }, [library.activeId, boardRef, cancelIllustration, discardReview]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/v1/agents', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Agent service is unavailable');
        setAgents(BoardAgentsSchema.parse(await response.json()));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setConnectionError('Agent service offline. Start the API to connect.');
      });
    return () => controller.abort();
  }, []);

  const viewport = useCanvasViewport(
    flow,
    pages,
    library.activeId,
    page === 'canvas' && canvasVisible,
  );
  async function arrangeDownward() {
    if (!board || busy || arranging) return;
    setArranging(true);
    try {
      const width = document.querySelector('.blueprint')?.clientWidth ?? 900;
      // Explicit arrangement is undoable; normal follow-ups still preserve hand-placed nodes.
      commit(await layoutBoard(board, board.agent, board, width, 'pinned'));
      viewport.readingView();
    } catch {
      setError('Could not arrange this board. Your current layout is unchanged.');
    } finally {
      setArranging(false);
    }
  }

  const undo = useCallback(
    (redo = false) => {
      if (busy) return;
      travel(redo);
      setSelected(null);
      setSelectedEdge(null);
    },
    [busy, travel],
  );
  useWorkspaceShortcuts({
    canDelete: !busy && page === 'canvas' && canvasVisible,
    editing: page === 'canvas' || page === 'settings',
    pages,
    selected,
    selectedEdge,
    clearSelection: clearDiagramSelection,
    undo,
  });
  async function generate(event?: FormEvent, text = prompt, freshCanvas = false) {
    event?.preventDefault();
    if (!text.trim() || busy) return;
    const callsAgent =
      agent !== 'demo' &&
      !terminalExampleFor(text, boardRef.current, !freshCanvas && attachments.length > 0);
    if (
      callsAgent &&
      (!BoardModelSettingsSchema.safeParse(modelPreferences[agent]).success ||
        modelPreferences[agent].model === 'default')
    ) {
      setError('Choose a valid, explicit model before generating.');
      setSettingsOpen(true);
      return;
    }
    // Provider mode: stop before a call the agent has no remaining window for.
    if (callsAgent && providerStatus?.blocked) {
      setError(
        `${PROVIDER_LABELS[agent]} has reached its ${providerStatus.reason.toLowerCase()}. It will be available again when the window resets.`,
      );
      return;
    }
    setChatSending(true);
    try {
      const isCurrent = library.captureSession();
      const chatBoardId = await library.ensureSaved();
      if (!isCurrent()) return;
      const mentioned = pages.documentRef.current
        ? pageMentions(text, boardPages(pages.documentRef.current))
        : [];
      const thread = await chat.begin(
        agent,
        agent === 'demo' ? 'built-in' : modelPreferences[agent].model,
        text,
        chatBoardId,
        mentioned,
      );
      if (!isCurrent()) return;
      const { newPage, previous, place, pageContext, rollback } = prepareAnswerPages(
        pages,
        boardHistory,
        goToPage,
        !!(answerOnNewPage && !freshCanvas && board && hasContent(board)),
        mentioned,
      );
      const focus = freshCanvas || newPage ? undefined : sentFocus;
      const inferred = chatPriority({
        prompt: text,
        focus,
        drawingTool: !freshCanvas && !newPage && drawingTool,
      });
      // A neutral request gives the model a choice. Preserve deliberate overrides.
      const requestedPriority =
        (!freshCanvas && priorityOverride) || (inferred.reason !== 'none' && inferred.priority);
      const result = await generation.generate(
        text,
        agent,
        modelPreferences,
        previous,
        freshCanvas || newPage ? null : selected,
        agent === 'demo' || freshCanvas ? [] : attachments,
        {
          place,
          rollback,
          boardId: chatBoardId,
          isCurrent,
          ...(newPage ? { newPages: true } : {}),
          conversation: chatConversation(thread.messages),
          memory: thread.memory,
          thread: thread.id,
          pages: pageContext,
          freshSession: !!thread.restart,
          focus,
          ...(requestedPriority ? { priority: requestedPriority } : {}),
        },
      );
      if (result && callsAgent) provider.record(agent as ProviderAgent);
      // Whatever the outcome, the provider's limits may have moved (or been reached).
      if (callsAgent) limits.afterRequest(agent);
      if (!result) rollback();
      if (newPage) setAnswerOnNewPage(false);
      const outcome: ChatOutcome =
        result === 'review' || result === 'model-review' ? 'review' : result ? 'applied' : 'failed';
      const saved = await chat.finish(
        thread,
        {
          text: result
            ? generation.responseText.current || 'Your answer is ready on Canvas.'
            : 'Generation stopped or failed. No generated proposal was applied.',
          outcome,
          memory: result ? generation.turn.current?.memory : undefined,
          pages: result ? generation.turn.current?.pages : undefined,
        },
        chatBoardId,
      );
      if (!isCurrent()) return;
      reviewThread.current = outcome === 'review' ? { thread: saved, boardId: chatBoardId } : null;
      if (!chatVisible.current) setChatUnread(true);
      if (result === 'model-review' && chatVisible.current && !chatDocked) setCanvasTab('canvas');
      if (result) {
        setPrompt('');
        setAttachments([]);
        setPriorityOverride(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this conversation.');
    } finally {
      setChatSending(false);
    }
  }

  async function demo(graph: BoardGraph = EMAIL_DEMO) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!(await library.open())) return;
      commit(
        await layoutBoard(
          graph,
          'demo',
          undefined,
          document.querySelector('.blueprint')?.clientWidth ?? 900,
        ),
      );
      setAgent('demo');
      setCanvasTab('canvas');
      setSelected(null);
      setSelectedEdge(null);
      navigate('/canvas');
      // On phones the sidebar covers the canvas; get it out of the way of the example.
      if (window.innerWidth <= 760) setRailOpen(false);
    } catch {
      setError('Could not arrange the example. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  const selectNode = useCallback(
    (id: string) => {
      setSelected(id);
      setSelectedEdge(null);
      setShowIcons(false);
      const point = boardRef.current?.positions[id];
      if (point) {
        // Sidebar/walkthrough selections can be several screens below the current view.
        requestAnimationFrame(() => {
          void flow.setCenter(point.x + NODE_WIDTH / 2, point.y + NODE_HEIGHT / 2, {
            zoom: Math.max(0.8, flow.getZoom()),
            duration: 250,
          });
        });
      }
    },
    [boardRef, flow],
  );
  const followBeat = useCallback(
    (beats: Beat[], index: number) => {
      const beat = beats[index]!;
      setPlayback(followCanvasStep(flow, boardRef.current, beats, index));
      // An open concept panel follows the film, without opening one for every step.
      if (beat.nodeId) {
        setSelected((current) => (current ? beat.nodeId! : null));
        setShowIcons(false);
      }
    },
    [flow, boardRef],
  );
  // Whether the next chat answer goes on a new page instead of the open one.
  const [answerOnNewPage, setAnswerOnNewPage] = useState(false);
  const [pageTurn, setPageTurn] = useState<{ key: number; direction: 'next' | 'previous' } | null>(
    null,
  );
  /** Turns to another page of this board: a fresh view, with nothing selected. */
  const goToPage = (id: string | null, direction?: 'next' | 'previous') => {
    openPage(id);
    setSelected(null);
    setSelectedEdge(null);
    drawing.select([]);
    closePlayer();
    if (direction) setPageTurn((turn) => ({ key: (turn?.key ?? 0) + 1, direction }));
  };
  const { openBoard, followBoardLink, backToBoard, canGoBack } = useBoardNavigation(
    library,
    pages,
    selected,
    page === 'canvas',
    selectNode,
    (targetPage) => {
      goToPage(targetPage);
      setCanvasTab('canvas');
      setAgent(boardRef.current?.agent ?? agent);
    },
  );
  const closePlayer = useCallback(() => {
    setPlayerOpen(false);
    setPlayback(null);
  }, []);
  const activeNode = board?.nodes.find((node) => node.id === selected);
  const activeEdge = board?.edges.find((edge) => edge.id === selectedEdge);
  const status = agents.find((entry) => entry.id === agent);
  const providerStatus = agent === 'demo' ? null : provider.statusOf(agent);
  const localTerminalExample = !!terminalExampleFor(prompt, board, attachments.length > 0);
  const { nodes, edges } = useBoardDiagram(presentation, selected, selectedEdge, playback, process);
  const changePositions = (changes: NodeChange<DiagramNode>[]) => {
    if (busy) return;
    setBoard((current) => {
      if (!current) return current;
      const positions = { ...current.positions };
      let changed = false;
      for (const change of changes)
        if (
          change.type === 'position' &&
          change.position &&
          !current.pinnedNodeIds?.includes(change.id)
        ) {
          positions[change.id] = change.position;
          changed = true;
        }
      return changed ? { ...current, positions } : current;
    });
  };
  const editNode = (patch: Partial<NonNullable<typeof activeNode>>) => {
    if (board && activeNode)
      commit({
        ...board,
        nodes: board.nodes.map((node) =>
          node.id !== activeNode.id
            ? node
            : patchBoardNode(node, patch, {
                narration: 'label' in patch || 'summary' in patch,
                drawing: 'icon' in patch && (patch.icon !== node.icon || !!node.customIcon),
              }),
        ),
      });
  };

  const newCanvas = async () => {
    if (!(await library.open())) return false;
    setSelected(null);
    setSelectedEdge(null);
    setPrompt('');
    setError('');
    setAttachments([]);
    setCanvasTab('canvas');
    return true;
  };
  const sidebar = (
    <AppSidebar
      mode={page}
      board={board}
      busy={working}
      readOnly={readOnly}
      user={user}
      onSignOut={onSignOut}
      library={library}
      commit={commit}
      selected={selected}
      selectNode={selectNode}
      explain={explain}
      setExplain={setExplain}
      onNew={async () => {
        if (!(await newCanvas())) return;
        navigate('/canvas');
        if (window.innerWidth <= 760) setRailOpen(false);
      }}
    />
  );
  // An empty canvas or a running generation keeps the composer open: it is the way to begin,
  // and the only place to cancel.
  const composerOpen = composerPreference || generation.busy || !board || !hasContent(board);
  const focusPrompt = () => {
    setCanvasTab('chat');
    focusAfterOpen.current = true;
    if (canvasTab === 'chat' && promptInput.current) promptInput.current.focus();
    else {
      focusAfterOpen.current = true;
      setComposerPreference(true);
    }
  };
  const focusSource =
    chatFocus && !drawing.selectedIds.length && selected
      ? (board?.nodes.find((node) => node.id === selected)?.label ?? null)
      : null;
  const chatComposer = (
    <>
      {board && (
        <ChatFocusBar
          focus={chatFocus}
          source={focusSource}
          excluded={focusExcluded}
          onExclude={(exclude) => setExcludedFocus(exclude ? focusKey : null)}
          priority={priority}
          reason={autoPriority.reason}
          overridden={priorityOverride !== null}
          onPriority={setPriorityOverride}
          disabled={busy}
        >
          {hasContent(board) && (
            <button
              type="button"
              className="chat-focus-priority"
              aria-pressed={answerOnNewPage}
              disabled={busy || (pages.document?.pages?.length ?? 1) >= MAX_BOARD_PAGES}
              title={
                answerOnNewPage
                  ? 'The answer goes on new pages after this one: one, or several for a deck. Click to answer on this page.'
                  : 'The answer changes this page. Click to put it on new pages instead, such as a deck.'
              }
              onClick={() => setAnswerOnNewPage((value) => !value)}
            >
              <FilePlus size={13} aria-hidden /> New pages
            </button>
          )}
        </ChatFocusBar>
      )}
      {board && !busy && (
        <NextSteps
          suggestions={[
            ...(agent !== 'demo' ? [RETURN_PATHS] : []),
            ...(board.suggestions ?? []).map((text) => ({ label: text, prompt: text })),
          ]}
          onPick={(suggestion) => {
            setPrompt(suggestion.prompt);
            focusPrompt();
          }}
        />
      )}
      <BoardComposer
        board={board}
        agent={agent}
        busy={busy}
        attachments={attachments}
        prompt={prompt}
        promptInput={promptInput}
        selected={selected}
        settingsOpen={settingsOpen}
        modelPreferences={modelPreferences}
        serverExecutables={serverExecutables}
        localTerminalExample={localTerminalExample}
        connectionError={connectionError}
        status={status}
        provider={{
          enabled: provider.settings.enabled,
          status: providerStatus,
          caps: agent === 'demo' ? { fiveHour: 0, weekly: 0 } : provider.settings.caps[agent],
          setEnabled: provider.setEnabled,
          setCaps: (caps) => {
            if (agent !== 'demo') provider.setCaps(agent, caps);
          },
        }}
        limits={{ entryOf: limits.entryOf, now: limits.now, check: limits.refresh }}
        generation={generation}
        generate={generate}
        setAttachments={setAttachments}
        setPrompt={setPrompt}
        setError={setError}
        setModelPreferences={setModelPreferences}
        setAgent={setAgent}
        setSettingsOpen={setSettingsOpen}
        setSelected={setSelected}
        pages={pageList}
      />
      {!busy && (
        <p className="composer-hint">
          <kbd>Enter</kbd> to send · <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line
        </p>
      )}
    </>
  );
  const railToggle = (
    <button
      className="rail-toggle"
      aria-label={railOpen ? 'Hide sidebar' : 'Show sidebar'}
      aria-expanded={railOpen}
      onClick={() => setRailOpen(!railOpen)}
    >
      <PanelLeft size={18} />
    </button>
  );

  if (page !== 'canvas')
    return (
      <div className={`workspace is-page ${railOpen ? 'rail-open' : 'rail-closed'}`}>
        {sidebar}
        <div className="page-scroll">
          <div className="page-toolbar">{railToggle}</div>
          {page === 'appearance' ? (
            <Suspense fallback={<p role="status">Loading settings…</p>}>
              <SettingsPage preferences={modelPreferences} onChange={setModelPreferences} />
            </Suspense>
          ) : page === 'account' && user ? (
            <Suspense fallback={<p role="status">Loading account…</p>}>
              <AccountPage user={user} onSignOut={onSignOut} />
            </Suspense>
          ) : page === 'search' ? (
            <SearchPage
              onOpen={async (id, conceptId, pageId) => {
                if (await openBoard(id, conceptId, pageId)) navigate('/canvas');
              }}
            />
          ) : page === 'boards' ? (
            <BoardsPage
              favorites={favorites}
              library={library}
              onCreated={() => navigate('/canvas')}
              onOpen={async (id) => {
                if (await openBoard(id)) navigate('/canvas');
              }}
            />
          ) : page === 'settings' && board ? (
            <CanvasSettingsPage
              board={board}
              busy={busy}
              commit={commit}
              visibility={
                library.entries.find((entry) => entry.id === library.activeId)?.visibility ??
                'private'
              }
              boardId={library.activeId}
              onVisibility={async (visibility) => {
                // Save first: a canvas that was never saved has no server record to share yet.
                await library.save().catch(() => undefined);
                const entry = (await library.refresh()).find(
                  (item) => item.id === library.activeId,
                );
                return !!entry && library.manage('share', entry, undefined, visibility);
              }}
            />
          ) : (
            <HomePage
              favorites={favorites}
              board={board}
              busy={working}
              library={library}
              onStart={async (question) => {
                if (!(await newCanvas())) return;
                navigate('/canvas');
                // Kept in the composer if the agent cannot run yet, so the question is not lost.
                setPrompt(question);
                void generate(undefined, question, true);
              }}
              onOpen={async (id) => {
                if (await openBoard(id)) navigate('/canvas');
              }}
              onExample={(graph) => void demo(graph)}
            />
          )}
        </div>
      </div>
    );
  return (
    <div className={`workspace ${railOpen ? 'rail-open' : 'rail-closed'}`}>
      {sidebar}

      <main className="workspace-main">
        <BoardHeader
          board={board}
          document={pages.document}
          boardId={library.activeId}
          busy={busy}
          working={working}
          saved={saved}
          railToggle={railToggle}
          tabs={
            page === 'canvas' && (
              <WorkspaceTabs
                tab={canvasTab}
                onSelect={(next) => (next === 'chat' ? focusPrompt() : setCanvasTab(next))}
                canvasStatus={generation.busy ? 'generating' : generation.review ? 'review' : null}
                chatUnread={chatUnread}
              />
            )
          }
          menus={
            <>
              {board &&
                (library.access !== 'owner' ||
                  library.entries.some((entry) => entry.id === library.activeId)) && (
                  <BoardLinks
                    key={`links:${library.activeId}`}
                    id={library.activeId}
                    onOpen={(id, concept, page) => void followBoardLink(id, concept, page)}
                    onBack={canGoBack ? () => void backToBoard() : undefined}
                  />
                )}
              {board &&
                library.access !== 'viewer' &&
                (library.access === 'editor' ||
                  library.entries.some((entry) => entry.id === library.activeId)) && (
                  <BoardSharing
                    key={library.activeId}
                    id={library.activeId}
                    owner={library.access === 'owner'}
                  />
                )}
              {board && !readOnly && <BoardGroups board={board} disabled={busy} commit={commit} />}
              {readOnly && !!presentation?.groups?.length && (
                <details className="header-menu board-groups">
                  <GroupsSummary />
                  <div className="header-menu-panel group-controls">
                    <p className="header-menu-title">Explore subgraphs</p>
                    {presentation.groups.map((group) => (
                      <label key={group.id}>
                        <input
                          type="checkbox"
                          checked={group.collapsed}
                          onChange={(event) =>
                            setViewGroups((current) => ({
                              ...current,
                              [group.id]: event.target.checked,
                            }))
                          }
                        />
                        Collapse {group.label}
                      </label>
                    ))}
                  </div>
                </details>
              )}
            </>
          }
          onImport={boardImport.chooseFile}
          collectionId={
            library.access === 'owner'
              ? library.entries.find((entry) => entry.id === library.activeId)?.collectionId
              : null
          }
          setError={setError}
        />
        {boardImport.review}
        {generation.busy &&
          (generation.activity.nodes.length > 0 || generation.activity.drawings.length > 0) && (
            <section className="streamed-preview" aria-label="Draft concepts">
              <h2>Draft concepts · not saved</h2>
              <p>
                Individual concepts and sketch drawings validated as they arrive. Connections and
                the full diagram still need validation and review.
              </p>
              {generation.activity.drawings.length > 0 && (
                <p role="status">
                  Sketching on the canvas: {generation.activity.drawings.length}{' '}
                  {generation.activity.drawings.length === 1 ? 'drawing' : 'drawings'} so far
                </p>
              )}
              <div>
                {generation.activity.nodes.map((node) => (
                  <article key={node.id}>
                    <strong>{node.label}</strong>
                    <p>{node.summary}</p>
                  </article>
                ))}
              </div>
            </section>
          )}
        <div className={`workspace-stage ${chatDocked ? 'is-docked' : ''}`}>
          <div
            id="canvas-panel"
            role="tabpanel"
            aria-labelledby="canvas-tab"
            hidden={!canvasVisible}
            className="canvas-and-detail"
          >
            <section
              className={`blueprint ${playerOpen ? 'is-playing' : ''}`}
              aria-label="Interactive diagram canvas"
            >
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                connectionMode={ConnectionMode.Loose}
                connectionRadius={28}
                reconnectRadius={24}
                edgesReconnectable={!busy}
                onReconnect={(edge, connection) => {
                  if (board && !busy) commit(connectBoard(board, connection, edge.id));
                }}
                onNodesChange={changePositions}
                onNodeClick={(_, node) => {
                  retractHeading();
                  // Drawing mode: a click on an icon does nothing until explanation is on.
                  if (!explain) return;
                  selectNode(node.id);
                }}
                onNodeDoubleClick={(_, node) => {
                  if (node.data.linkedBoardId) void followBoardLink(node.data.linkedBoardId);
                }}
                onEdgeClick={(_, edge) => {
                  retractHeading();
                  setSelectedEdge(edge.id);
                  setSelected(null);
                }}
                onPaneClick={() => {
                  retractHeading();
                  setSelected(null);
                  setSelectedEdge(null);
                }}
                // Only the reader's own panning counts; programmatic moves pass no event.
                onMoveStart={(event) => {
                  if (event) retractHeading();
                }}
                onNodeDragStart={() => {
                  retractHeading();
                  begin();
                }}
                onNodeDragStop={(_, node) => {
                  const current = boardRef.current;
                  if (current)
                    end({
                      ...current,
                      positions: { ...current.positions, [node.id]: node.position },
                    });
                }}
                onConnect={(connection) => {
                  if (board && !busy) commit(connectBoard(board, connection, crypto.randomUUID()));
                }}
                nodesDraggable={!busy}
                nodesConnectable={!busy}
                deleteKeyCode={null}
                snapToGrid
                snapGrid={[24, 24]}
                minZoom={0.25}
                maxZoom={1.7}
                panOnScroll
                panOnScrollMode={PanOnScrollMode.Vertical}
                zoomOnScroll={false}
                zoomOnPinch
              >
                <Background
                  id="fine"
                  variant={BackgroundVariant.Lines}
                  gap={24}
                  color="var(--bp-grid)"
                  lineWidth={0.6}
                />
                <Background
                  id="major"
                  variant={BackgroundVariant.Lines}
                  gap={120}
                  color="var(--bp-grid-major)"
                  lineWidth={1}
                />
                <DrawingLayer
                  clock={drawingClock}
                  playback={playback}
                  drawing={drawing}
                  provisional={generation.busy ? generation.activity.drawings : undefined}
                />
                {presentation && <GroupBoundaries board={presentation} />}
              </ReactFlow>
              <div ref={stage} className="playback-stage" />
              {board && canvasVisible && !playerOpen && !drawing.active && !generation.busy && (
                <PageModel key={library.activeId + pageId} board={board} />
              )}
              <DrawingControls drawing={drawing} />
              {board && (
                <div className={`canvas-heading ${headingOpen ? 'is-open' : 'is-collapsed'}`}>
                  <button
                    className="canvas-kicker"
                    aria-expanded={headingOpen}
                    aria-controls="big-picture"
                    aria-label={headingOpen ? 'Hide the big picture' : 'Show the big picture'}
                    title={headingOpen ? 'Tuck away' : 'Show the big picture'}
                    onClick={() =>
                      setHeadingState({
                        boardId: library.activeId,
                        mode: headingOpen ? 'closed' : 'open',
                      })
                    }
                  >
                    <span className="kicker-dot" />
                    THE BIG PICTURE
                    <span className="kicker-title">{board.title}</span>
                    <ChevronUp className="chevron" size={13} aria-hidden />
                  </button>
                  <div className="canvas-heading-body" id="big-picture" aria-hidden={!headingOpen}>
                    <div>
                      {openPageName && (
                        <span className="canvas-page-name">
                          <BookOpen size={12} aria-hidden /> {openPageName}
                        </span>
                      )}
                      <h2>{board.title}</h2>
                      <p>{board.description}</p>
                    </div>
                  </div>
                  {/* In the heading's flow, so it always sits below the text rather than over it. */}
                  {!playerOpen && canPlay(board) && (
                    <button
                      className="play-process"
                      disabled={working}
                      onClick={() => {
                        setSelected(null);
                        setSelectedEdge(null);
                        retractHeading();
                        setPlayerOpen(true);
                      }}
                    >
                      <Play size={13} fill="currentColor" /> Play the process
                    </button>
                  )}
                </div>
              )}
              {pages.document && !playerOpen && (
                <BoardPages
                  document={pages.document}
                  pageId={pageId}
                  boardId={library.activeId}
                  editable={!busy && !playerOpen}
                  // A chat answer in progress or under review belongs to the page on screen.
                  locked={generation.busy || chatSending || !!generation.review}
                  onOpen={goToPage}
                  onChange={(next) => boardHistory.commit(next)}
                />
              )}
              {pageTurn && (
                <div
                  key={pageTurn.key}
                  className={`page-turn is-${pageTurn.direction}`}
                  aria-hidden
                  onAnimationEnd={() => setPageTurn(null)}
                />
              )}
              <CanvasTools
                pages={pages}
                busy={busy}
                readOnly={readOnly}
                history={history}
                undo={undo}
                viewport={viewport}
                arrangeDownward={arrangeDownward}
                selectNode={selectNode}
                disclosure={toolsDisclosure}
              />
              {showWelcome && (
                <CanvasWelcome
                  busy={busy}
                  onQuestion={(question) => {
                    setPrompt(question);
                    focusPrompt();
                  }}
                />
              )}
              <span className="canvas-coordinate">
                OPSIS / VISUAL FIELD{' '}
                {board?.nodes.length
                  ? `— ${String(board.nodes.length).padStart(2, '0')} CONCEPTS`
                  : board?.drawings?.length
                    ? `— ${visibleDrawings(board).length} MARKS`
                    : '— 01'}
              </span>
              <div className={`composer-wrap ${composerOpen ? '' : 'is-minimized'}`}>
                {library.error && (
                  <div className="workspace-error" role="alert">
                    <span>{library.error}</span>
                    <button onClick={() => void library.save().catch(() => undefined)}>
                      Retry save
                    </button>
                    {board && (
                      <button disabled={busy} onClick={() => void library.saveCopy()}>
                        Save as separate board
                      </button>
                    )}
                  </div>
                )}
                {generation.review?.model && canvasVisible && (
                  <Suspense fallback={<p role="status">Loading model preview…</p>}>
                    <ChatModelReview
                      proposal={generation.review.model}
                      stale={board?.model3d !== generation.review.before.model3d}
                      finish={(decision) => {
                        const pending = generation.review;
                        if (!pending) return;
                        settleReview(decision === 'discard' ? 'discarded' : 'applied');
                        if (decision === 'apply') {
                          generation.apply(pending.candidate);
                          clearDiagramSelection();
                        } else {
                          pending.rollback?.();
                          generation.discard();
                        }
                      }}
                    />
                  </Suspense>
                )}
                {generation.review && !generation.review.model && canvasVisible && (
                  <GenerationReview
                    {...generation.review}
                    apply={(accepted) => {
                      settleReview(
                        boardReviewChanges(accepted, generation.review!.candidate).length
                          ? 'partial'
                          : 'applied',
                      );
                      generation.apply(accepted);
                      setSelected(null);
                      setSelectedEdge(null);
                    }}
                    discard={() => {
                      settleReview('discarded');
                      generation.discard();
                    }}
                  />
                )}
                {error && canvasTab === 'canvas' && (
                  <div className="workspace-error" role="alert">
                    <CircleAlert size={16} aria-hidden />
                    <span>{error}</span>
                    <button aria-label="Dismiss error" onClick={() => setError('')}>
                      <X size={15} />
                    </button>
                  </div>
                )}
                {generation.busy && canvasTab === 'canvas' && (
                  <>
                    <AgentActivity
                      activity={generation.activity}
                      elapsed={generation.elapsed}
                      agent={agent === 'demo' ? 'Demo' : PROVIDER_LABELS[agent]}
                    />
                    <button onClick={generation.cancel}>Stop generation</button>
                  </>
                )}
                {board && playerOpen ? (
                  <Suspense fallback={<p role="status">Loading player…</p>}>
                    <ProcessPlayer
                      stage={stage}
                      onDrawingTime={drawingClock.set}
                      key={library.activeId}
                      board={board}
                      disabled={working || !canvasVisible}
                      process={process}
                      onBeat={followBeat}
                      onClose={closePlayer}
                      // Drawings change the board, so they are for the owner only.
                      {...(readOnly || !board.nodes.length
                        ? {}
                        : {
                            illustration: {
                              busy: illustrator.busy,
                              elapsed: illustrator.elapsed,
                              activity: illustrator.activity,
                              message: illustrator.message,
                              available:
                                agent === 'demo' ||
                                !!modelPreferences[agent].executablePath ||
                                status?.available !== false,
                              redraw: board.nodes.every((node) => node.illustration),
                              onIllustrate: () =>
                                void illustrator.illustrate(agent, modelPreferences),
                            },
                          })}
                    />
                  </Suspense>
                ) : readOnly && board ? (
                  <div className="viewer-bar" role="status">
                    <span className="viewer-badge">
                      <Eye size={14} /> Viewing
                    </span>
                    <span className="viewer-text">
                      <strong>{library.owner || 'Someone'}’s canvas</strong>
                      <small>Public · you can explore and play it, not change it</small>
                    </span>
                    <button
                      className="viewer-copy"
                      disabled={working}
                      onClick={() => void library.saveCopy()}
                    >
                      <Copy size={14} /> Save a copy
                    </button>
                  </div>
                ) : chatDocked ? null : (
                  <button className="composer-pill" onClick={focusPrompt}>
                    <MessageSquarePlus size={15} aria-hidden /> Open chat
                    {chatUnread && <span className="pill-unread" title="New reply" />}
                  </button>
                )}
              </div>
            </section>
            {activeNode && board && (
              <ConceptDetails
                selectEdge={(id) => {
                  setSelectedEdge(id);
                  setSelected(null);
                }}
                key={activeNode.id}
                board={board}
                boardRef={boardRef}
                activeNode={activeNode}
                linkTargets={library.entries.filter(
                  (entry) => entry.id !== library.activeId && !entry.archived,
                )}
                followLink={(id) => void followBoardLink(id)}
                process={process}
                busy={busy}
                showIcons={showIcons}
                focusPrompt={focusPrompt}
                commit={commit}
                editNode={editNode}
                selectNode={selectNode}
                setSelected={setSelected}
                setPrompt={setPrompt}
                setShowIcons={setShowIcons}
                setArranging={setArranging}
                readInfo={() => setCanvasTab('info')}
              />
            )}
            {activeEdge && board && (
              <ConnectionDetails
                board={board}
                activeEdge={activeEdge}
                busy={busy}
                commit={commit}
                onClose={() => setSelectedEdge(null)}
              />
            )}
          </div>
          <div
            id="chat-panel"
            role="tabpanel"
            aria-labelledby="chat-tab"
            hidden={canvasTab !== 'chat'}
          >
            {canvasTab === 'chat' && (
              <BoardChat
                chat={chat}
                busy={working}
                layout={chatLayout}
                onLayout={setChatDockPreference}
                onClose={() => setCanvasTab('canvas')}
                onSelect={(nextAgent, model) => {
                  setAgent(nextAgent);
                  if (nextAgent !== 'demo')
                    setModelPreferences((before) => ({
                      ...before,
                      [nextAgent]: { ...before[nextAgent], model },
                    }));
                }}
                progress={
                  generation.busy && (
                    <>
                      <AgentActivity
                        activity={generation.activity}
                        elapsed={generation.elapsed}
                        agent={agent === 'demo' ? 'Demo' : PROVIDER_LABELS[agent]}
                      />
                      <button className="chat-stop" onClick={generation.cancel}>
                        Stop generation
                      </button>
                    </>
                  )
                }
                review={!!generation.review}
                onReview={() => {
                  if (!chatDocked) setCanvasTab('canvas');
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLElement>('.generation-review button')
                      ?.focus({ preventScroll: false }),
                  );
                }}
                onShowCanvas={() => setCanvasTab('canvas')}
                error={error}
                onDismissError={() => setError('')}
                sessionNote={
                  (agent === 'claude' || agent === 'codex') &&
                  modelPreferences[agent].connection !== 'api'
                    ? `${PROVIDER_LABELS[agent]} resumes its own session for each thread`
                    : undefined
                }
                pages={pageList}
                onOpenPage={(id) => {
                  // Pages stay put while an answer is being written for one of them.
                  if (working) return;
                  goToPage(id);
                  if (!chatDocked) setCanvasTab('canvas');
                }}
                mode={{
                  full: agent !== 'demo' && modelPreferences[agent].access === 'full',
                  fast: agent !== 'demo' && !!modelPreferences[agent].fast,
                }}
              >
                {readOnly ? (
                  <p className="chat-muted">
                    This board is read-only. Save your own copy to generate changes.
                  </p>
                ) : (
                  chatComposer
                )}
              </BoardChat>
            )}
          </div>
          <div
            id="model-panel"
            role="tabpanel"
            aria-labelledby={canvasTab === 'model' ? 'model-tab' : undefined}
            hidden={canvasTab !== 'model'}
          >
            {canvasTab === 'model' && (
              <Suspense fallback={<p role="status">Opening model…</p>}>
                <ModelWorkspace
                  agents={{ boardId: library.activeId, provider, preferences: modelPreferences }}
                  key={`${library.activeId}:${pageId}:${busy || playerOpen}`}
                  board={board}
                  editable={!busy && !playerOpen}
                  commit={commit}
                  undo={!busy && history.past.length ? () => undo() : null}
                  redo={!busy && history.future.length ? () => undo(true) : null}
                />
              </Suspense>
            )}
          </div>
          <div
            id="info-panel"
            role="tabpanel"
            aria-labelledby="info-tab"
            className="info-panel"
            hidden={canvasTab !== 'info'}
          >
            {canvasTab === 'info' && (
              <InfoBook
                document={pages.document}
                pageId={pageId}
                boardId={library.activeId}
                editable={!busy && !playerOpen}
                locked={generation.busy || chatSending || !!generation.review}
                onOpenPage={goToPage}
                onCommit={commit}
                history={{
                  canUndo: !busy && history.past.length > 0,
                  canRedo: !busy && history.future.length > 0,
                  onUndo: () => undo(),
                  onRedo: () => undo(true),
                }}
                onShowConcept={(id) => {
                  setCanvasTab('canvas');
                  requestAnimationFrame(() => selectNode(id));
                }}
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

export function Workspace(props: WorkspaceProps) {
  // Resolve interrupted edits before mounting autosave, polling or deep-link navigation.
  const [local] = useState(restoreLibrary);
  const [initial, setInitial] = useState(() => (needsRecoveryReview(local) ? null : local));
  if (!initial) return <RecoveryReview local={local} onOpen={setInitial} />;
  return (
    <ReactFlowProvider>
      <BoardWorkspace {...props} initial={initial} />
    </ReactFlowProvider>
  );
}
