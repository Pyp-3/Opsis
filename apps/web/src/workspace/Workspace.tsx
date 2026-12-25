import { apiFetch as fetch } from '../app-url';
import { LegacyBatchReview } from './LegacyBatchReview';
import { PROVIDER_LABELS, type BundledImage } from '@opsis/schema';
import { BoardSharing } from './BoardSharing';
import { BoardGroups, GroupBoundaries, GroupsSummary } from './BoardGroups';
import { useRememberedOpen } from './useRememberedOpen';
import { readingViewport, NODE_HEIGHT } from './geometry';
import { canvasContentBounds } from './canvas-footprints';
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
  getViewportForBounds,
  type NodeChange,
} from '@xyflow/react';
import {
  ArrowUpRight,
  BookOpen,
  FilePlus,
  ChevronUp,
  ChevronsRight,
  MessageSquarePlus,
  Copy,
  Eye,
  CircleAlert,
  Expand,
  Palette,
  PanelLeft,
  Play,
  Plus,
  Redo2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
  ListTree,
  ArrowDownToLine,
  Wrench,
} from 'lucide-react';
import {
  LegacyBundleSchema,
  boardFromText,
  type BoardDocument,
  BOARD_MODEL_CHOICES,
  BoardAgentsSchema,
  BoardModelSettingsSchema,
  patchBoardNode,
  EMAIL_DEMO,
  type BoardGraph,
  addBoardPage,
  MAX_BOARD_PAGES,
  boardPages,
  pageMentions,
  updateBoardPage,
  withBoardPage,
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
} from '@opsis/schema';
import { useProcessEngine } from './useProcessEngine';
import { useIllustrator } from './useIllustrator';
import { AgentActivity } from './AgentActivityView';
import { layoutBoard, NODE_WIDTH, removeNode } from './model';
import { connectBoard } from './connections';
import { readModelPreferences } from './model-settings';
import { useBoardHistory } from './useBoardHistory';
import { rememberedPage, rememberPage, useBoardPages } from './useBoardPages';
import { BoardPages, newPageId } from './BoardPages';
import { restoreLibrary, useBoardLibrary } from './useBoardLibrary';
import { useBoardGeneration } from './useBoardGeneration';
import { GenerationReview } from './GenerationReview';
import { importBoard } from './migration';
import { fileIntoCollectionNamed, splitBoardFile } from './board-file';
import { restoreBundledImages } from './info-images';
const ProcessPlayer = lazy(() =>
  import('./ProcessPlayer').then((module) => ({ default: module.ProcessPlayer })),
);
import { applyLook, lookOf } from './canvas-theme';
import { NextSteps, RETURN_PATHS } from './NextSteps';
import { BrandMark } from './BrandMark';
import { BoardsPage } from './BoardsPage';
import { SearchPage } from './SearchPage';
import { HomePage } from './HomePage';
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
import { revealed } from './playback';
import { AppSidebar, applySavedRailWidth, CLOSE_RAIL, type SidebarMode } from './AppSidebar';
import { RoutedConnection } from './RoutedConnection';
import { ROW_GAP, nodeHeight } from './geometry';
import '@xyflow/react/dist/style.css';
import './workspace.css';

import { useProviderUsage, type ProviderAgent } from './provider-usage';
import { isLimitProvider, useProviderLimits } from './useProviderLimits';

const EXPLAIN_KEY = 'opsis:explain';
const hasContent = (board: BoardDocument) => board.nodes.length > 0 || !!board.drawings?.length;
const nodeTypes = { concept: IconNode };
const edgeTypes = { routed: RoutedConnection };

type WorkspaceProps = {
  user?: User;
  onSignOut?: () => void;
  /** Why this account's settings could not load; defaults apply meanwhile. */
  settingsError?: string;
};

function BoardWorkspace({ user, onSignOut, settingsError }: WorkspaceProps) {
  const [initial] = useState(restoreLibrary);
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
  const [playerOpen, setPlayerOpen] = useState(false);
  const illustrator = useIllustrator(boardRef, setBoard, usageBoardRef);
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
  const limits = useProviderLimits(
    isLimitProvider(agent) && modelPreferences[agent].connection !== 'api' ? agent : null,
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
  const [boardTrail, setBoardTrail] = useState<
    { id: string; concept?: string | undefined; page?: string | null }[]
  >([]);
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
  const showWelcome =
    (!board || (board.nodes.length === 0 && !board.drawings?.length)) &&
    !pages.document?.pages &&
    !drawing.active;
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
  const [legacyBundle, setLegacyBundle] = useState<{
    id: string;
    data: ReturnType<typeof LegacyBundleSchema.parse>;
  } | null>(null);
  const [importPreview, setImportPreview] = useState<BoardDocument | null>(null);
  // The collection an imported board file names; the new board is filed there.
  const [importCollection, setImportCollection] = useState<string | null>(null);
  // The pictures an imported board file carries, uploaded again once the board is saved.
  const [importImages, setImportImages] = useState<BundledImage[]>([]);
  const importInput = useRef<HTMLInputElement>(null);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  // The composer and canvas tools can be tucked away to give the canvas more room.
  const [composerPreference, setComposerPreference] = useRememberedOpen(
    'opsis:composer-open',
    true,
  );
  const [toolsOpen, setToolsOpen] = useRememberedOpen('opsis:canvas-tools-open', true);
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
  // Delete the selected concept or connection with the Delete/Backspace key. Routed through
  // commit() so it is one undoable action and the board document stays in sync (ReactFlow's
  // own deletion is disabled via deleteKeyCode). Ignored while typing in a field.
  useEffect(() => {
    if (readOnly || page !== 'canvas' || !canvasVisible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable ||
          /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) ||
          target.closest('[contenteditable="true"]'))
      )
        return;
      const current = boardRef.current;
      if (!current || busy) return;
      if (selected) {
        event.preventDefault();
        commit(removeNode(current, selected));
        setSelected(null);
      } else if (selectedEdge) {
        event.preventDefault();
        commit({ ...current, edges: current.edges.filter((edge) => edge.id !== selectedEdge) });
        setSelectedEdge(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readOnly, page, canvasVisible, busy, selected, selectedEdge, boardRef, commit]);
  const readingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The big picture opens with each canvas, tucks itself away once the reader starts working
  // on the canvas, and stays the way the reader last set it until another canvas opens.
  const [headingState, setHeadingState] = useState<{
    boardId: string;
    mode: 'auto' | 'open' | 'closed';
  }>({ boardId: library.activeId, mode: 'auto' });
  const headingMode = headingState.boardId === library.activeId ? headingState.mode : 'auto';
  const headingOpen = headingMode !== 'closed';
  const retractHeading = useCallback(() => {
    if (headingMode === 'auto' && boardRef.current?.nodes.length)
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

  const fit = useCallback(() => {
    if (readingTimer.current) clearTimeout(readingTimer.current);
    const canvas = document.querySelector('.blueprint');
    const height = canvas?.clientHeight ?? 700;
    const headingElement = canvas?.querySelector<HTMLElement>('.canvas-heading');
    const heading = headingElement?.offsetHeight ?? 0;
    const composer = canvas?.querySelector<HTMLElement>('.composer-wrap')?.offsetHeight ?? 0;
    const padding = {
      top: `${Math.min(height * 0.3, heading + 32)}px`,
      bottom: `${Math.min(height * 0.4, composer + 36)}px`,
      x: '48px',
    } as const;
    const current = boardRef.current;
    if (current?.drawings?.length) {
      const nodes = flow
        .getNodes()
        .filter((node) => !node.hidden)
        .map((node) => {
          const internal = flow.getInternalNode(node.id);
          return {
            ...(internal?.internals.positionAbsolute ?? node.position),
            width: internal?.measured.width ?? node.width ?? NODE_WIDTH,
            height: internal?.measured.height ?? node.height ?? NODE_HEIGHT,
          };
        });
      const bounds = canvasContentBounds(current, nodes);
      if (bounds) {
        // A wrapped heading can be taller than 30% of the canvas, especially with
        // offline/platform fonts. Reserve its actual bottom, not that legacy cap.
        const headingBottom =
          headingElement && canvas
            ? Math.max(
                0,
                headingElement.getBoundingClientRect().bottom - canvas.getBoundingClientRect().top,
              )
            : 0;
        void flow.setViewport(
          getViewportForBounds(bounds, canvas?.clientWidth ?? 900, height, 0.25, 1.1, {
            ...padding,
            top: `${headingBottom + 16}px`,
          }),
          { duration: 300 },
        );
        return;
      }
    }
    void flow.fitView({
      padding,
      duration: 300,
      maxZoom: 1.1,
    });
  }, [flow, boardRef]);
  const readingView = useCallback(() => {
    const current = boardRef.current;
    if (!current) return;
    const positions = current.nodes.map((node) => current.positions[node.id]).filter((p) => !!p);
    if (!positions.length) return;
    const canvas = document.querySelector('.blueprint');
    void flow.setViewport(
      readingViewport(positions, canvas?.clientWidth ?? 900, canvas?.clientHeight ?? 700),
      { duration: 250 },
    );
  }, [flow, boardRef]);
  const hasBoard = !!board;
  const onCanvas = page === 'canvas';
  useEffect(() => {
    if (!onCanvas) return;
    const timer = setTimeout(readingView, 100);
    readingTimer.current = timer;
    return () => clearTimeout(timer);
  }, [hasBoard, library.activeId, pageId, readingView, onCanvas]);
  async function arrangeDownward() {
    if (!board || busy || arranging) return;
    setArranging(true);
    try {
      const width = document.querySelector('.blueprint')?.clientWidth ?? 900;
      // Explicit arrangement is undoable; normal follow-ups still preserve hand-placed nodes.
      commit(await layoutBoard(board, board.agent, board, width, 'pinned'));
      readingView();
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
  const editing = page === 'canvas' || page === 'settings';
  useEffect(() => {
    if (!editing) return;
    const handler = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input,textarea,select,[contenteditable]')
      )
        return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undo(event.shiftKey);
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        undo(true);
      }
      if (event.key === 'Escape') {
        setSelected(null);
        setSelectedEdge(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [undo, editing]);

  /**
   * A chat answer on its own new page, and any further pages it wrote after that one, in one
   * undoable step. Each page takes its answer's title; the board keeps its own.
   */
  const placeOnNewPage = (page: string, candidate: BoardDocument, more: BoardDocument[] = []) => {
    let whole = pages.documentRef.current;
    if (!whole) return;
    if (!boardPages(whole).some((entry) => entry.id === page))
      whole = addBoardPage(whole, { id: page, title: 'New page' });
    const { title, description } = whole;
    const fill = (board: BoardDocument, id: string, answer: BoardDocument) =>
      withBoardPage(updateBoardPage(board, id, { title: answer.title.slice(0, 60) }), id, {
        ...answer,
        title,
        description,
      });
    let next = fill(whole, page, candidate);
    let after = page;
    for (const answer of more) {
      if (boardPages(next).length >= MAX_BOARD_PAGES) break;
      const id = newPageId();
      next = fill(addBoardPage(next, { id, title: 'New page' }, { after }), id, answer);
      after = id;
    }
    boardHistory.commit(next);
  };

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
      // The answer goes to the page it was asked from, even if the reader turns the page, or to
      // a new page after it.
      const sourcePage = pageId;
      const whole = pages.documentRef.current;
      const newPage =
        answerOnNewPage && !freshCanvas && whole && board && hasContent(board) ? newPageId() : null;
      let previous = boardRef.current;
      let added: BoardDocument | null = null;
      if (newPage && whole) {
        added = addBoardPage(
          whole,
          { id: newPage, title: 'New page' },
          { after: sourcePage, firstPage: { id: newPageId(), title: 'Page 1' } },
        );
        boardHistory.commit(added);
        goToPage(newPage, 'next');
        // Like a new canvas: the agent writes a fresh diagram rather than a follow-up.
        previous = null;
      }
      const place = (candidate: BoardDocument, more: BoardDocument[]) => {
        const current = pages.documentRef.current;
        // Someone else removed the page meanwhile: the answer gets a page of its own again.
        const gone =
          !!sourcePage && !!current && !boardPages(current).some((page) => page.id === sourcePage);
        if (newPage || gone) placeOnNewPage(newPage ?? sourcePage!, candidate, more);
        else pages.commitTo(sourcePage, candidate);
      };
      const focus = freshCanvas || newPage ? undefined : sentFocus;
      // On a board with several pages the agent gets an index of them, the pages this message
      // names with @page in full, and may ask to read others.
      const boardNow = pages.documentRef.current;
      const answerPage = newPage ?? sourcePage;
      const pageContext =
        boardNow && answerPage && boardPages(boardNow).length > 1
          ? { document: boardNow, current: answerPage, mentions: mentioned }
          : undefined;
      const result = await generation.generate(
        text,
        agent,
        modelPreferences,
        previous,
        freshCanvas || newPage ? null : selected,
        agent === 'demo' || freshCanvas ? [] : attachments,
        {
          place,
          boardId: chatBoardId,
          isCurrent,
          ...(newPage ? { newPages: true } : {}),
          conversation: chatConversation(thread.messages),
          memory: thread.memory,
          thread: thread.id,
          pages: pageContext,
          freshSession: !!thread.restart,
          focus,
          priority: freshCanvas
            ? chatPriority({ prompt: text }).priority
            : (priorityOverride ?? chatPriority({ prompt: text, focus, drawingTool }).priority),
        },
      );
      if (result && callsAgent) provider.record(agent as ProviderAgent);
      // Whatever the outcome, the provider's limits may have moved (or been reached).
      if (callsAgent) limits.afterRequest(agent);
      // A new page the answer never filled is taken away again.
      if (!result && added && pages.documentRef.current === added) {
        boardHistory.travel();
        goToPage(sourcePage);
      }
      if (newPage) setAnswerOnNewPage(false);
      const outcome: ChatOutcome = result === 'review' ? 'review' : result ? 'applied' : 'failed';
      const saved = await chat.finish(
        thread,
        {
          text: result
            ? generation.responseText.current || 'A diagram is ready on Canvas.'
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

  const selectNode = (id: string) => {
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
  };
  const followBeat = useCallback(
    (beats: Beat[], index: number) => {
      const beat = beats[index]!;
      // The opening overview shows the whole board; later steps reveal it progressively.
      setPlayback(
        beat.nodeId
          ? { ...revealed(beats, index), nodeId: beat.nodeId, edgeId: beat.edgeId }
          : null,
      );
      // An open concept panel follows the film, without opening one for every step.
      if (beat.nodeId) {
        setSelected((current) => (current ? beat.nodeId! : null));
        setShowIcons(false);
      }
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const point = beat.nodeId ? boardRef.current?.positions[beat.nodeId] : null;
      if (!point) {
        void flow.fitView({ padding: 0.22, duration: still ? 0 : 500, maxZoom: 1.1 });
        return;
      }
      // Keep the current step above the player bar that covers the bottom of the canvas.
      void flow.setCenter(point.x + NODE_WIDTH / 2, point.y + 130, {
        zoom: Math.max(0.85, flow.getZoom()),
        duration: still ? 0 : 650,
      });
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
  // Links an agent shares through the MCP server open that board: /canvas?board=<id>.
  const { open: openLibraryBoard, activeId: startingId } = library;
  const linkHandled = useRef(false);
  /** A concept to select and centre once its board is on the canvas (search, links). */
  const pendingFocus = useRef<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const linked = params.get('board');
    if (!linked || linkHandled.current) return;
    linkHandled.current = true;
    pendingFocus.current = params.get('concept');
    // A page link opens that page; for a hidden page it is what lets a viewer see it.
    const linkedPage = params.get('page');
    window.history.replaceState(null, '', location.pathname);
    if (linkedPage) openPage(linkedPage);
    if (linked !== startingId || linkedPage) void openLibraryBoard(linked, linkedPage);
  }, [openLibraryBoard, openPage, startingId]);
  const openBoard = async (id: string, conceptId?: string, page?: string) => {
    if (id !== library.activeId && !(await library.open(id))) return false;
    goToPage(page ?? null);
    setCanvasTab('canvas');
    setAgent(boardRef.current?.agent ?? agent);
    pendingFocus.current = conceptId ?? null;
    return true;
  };
  const followBoardLink = async (id: string, conceptId?: string, page?: string) => {
    const previous = { id: library.activeId, concept: selected ?? undefined, page: pageId };
    if (await openBoard(id, conceptId, page)) {
      setBoardTrail((trail) => [...trail, previous].slice(-40));
      navigate('/canvas');
    }
  };
  const backToBoard = async () => {
    const previous = boardTrail.at(-1);
    if (previous && (await openBoard(previous.id, previous.concept, previous.page ?? undefined)))
      setBoardTrail((trail) => trail.slice(0, -1));
  };
  useEffect(() => {
    const target = pendingFocus.current;
    if (page !== 'canvas' || !target || !board?.nodes.some((node) => node.id === target)) return;
    pendingFocus.current = null;
    selectNode(target);
  });
  // Ctrl/⌘ K opens search from anywhere in the workspace.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey) || event.altKey)
        return;
      event.preventDefault();
      navigate('/search');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const closePlayer = useCallback(() => {
    setPlayerOpen(false);
    setPlayback(null);
  }, []);
  const activeNode = board?.nodes.find((node) => node.id === selected);
  const activeEdge = board?.edges.find((edge) => edge.id === selectedEdge);
  const status = agents.find((entry) => entry.id === agent);
  const providerStatus = agent === 'demo' ? null : provider.statusOf(agent);
  const localTerminalExample = !!terminalExampleFor(prompt, board, attachments.length > 0);
  const modelLabel =
    agent === 'demo'
      ? ''
      : (BOARD_MODEL_CHOICES[agent].find((choice) => choice.id === modelPreferences[agent].model)
          ?.label ??
        (modelPreferences[agent].model || 'Choose a model'));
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
  const composerOpen = composerPreference || generation.busy || !board || board.nodes.length === 0;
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
        modelLabel={modelLabel}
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
                    onBack={boardTrail.length ? () => void backToBoard() : undefined}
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
          onImport={() => importInput.current?.click()}
          collectionId={
            library.access === 'owner'
              ? library.entries.find((entry) => entry.id === library.activeId)?.collectionId
              : null
          }
          setError={setError}
        />
        <input
          ref={importInput}
          type="file"
          accept=".json,.txt,.md,application/json,text/plain,text/markdown"
          hidden
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            try {
              // Files carry their pictures; only the board itself is sent in one request.
              if (file.size > 120_000_000) throw new Error('This file is too large.');
              const text = await file.text();
              if (/\.json$/i.test(file.name)) {
                const bundle = LegacyBundleSchema.safeParse(JSON.parse(text));
                if (bundle.success) {
                  setLegacyBundle({ id: crypto.randomUUID(), data: bundle.data });
                  setImportPreview(null);
                  setError('');
                  return;
                }
              }
              const parsed = /\.(txt|md)$/i.test(file.name)
                ? null
                : splitBoardFile(JSON.parse(text));
              const next = parsed
                ? await importBoard(parsed.board)
                : boardFromText(text, file.name);
              setImportPreview(next);
              setImportCollection(parsed?.collection ?? null);
              setImportImages(parsed?.images ?? []);
              setLegacyBundle(null);
              setError('');
            } catch {
              setError(
                'Could not import this file. Use a v2/legacy JSON board or plain text/Markdown with up to 50 sections and 100,000 characters. Your canvas is unchanged.',
              );
            }
          }}
        />
        {legacyBundle && (
          <LegacyBatchReview
            key={legacyBundle.id}
            bundle={legacyBundle.data}
            onClose={() => setLegacyBundle(null)}
            onSaved={library.refresh}
          />
        )}
        {importPreview && (
          <section className="import-preview" aria-label="Import review">
            <h2>Review import: {importPreview.title}</h2>
            <p>{importPreview.description}</p>
            <p>
              {importPreview.nodes.length} concepts · {importPreview.edges.length} relationships.
              Original file remains unchanged.
            </p>
            {importCollection && (
              <p>Files into your “{importCollection}” collection, creating it if needed.</p>
            )}
            <ul>
              {importPreview.nodes.map((node) => (
                <li key={node.id}>
                  <strong>{node.label}</strong>
                  <p>{node.summary}</p>
                </li>
              ))}
            </ul>
            <button
              disabled={working}
              onClick={async () => {
                if (!(await library.open())) return;
                commit(importPreview);
                setAgent(importPreview.agent);
                setSelected(null);
                setSelectedEdge(null);
                setImportPreview(null);
                if (importImages.length) {
                  const restored = await library
                    .ensureSaved()
                    .then((id) =>
                      restoreBundledImages([{ boardId: id, board: importPreview }], importImages),
                    )
                    .catch(() => ({ restored: 0, failed: importImages.length }));
                  setImportImages([]);
                  if (restored.failed)
                    setError(
                      `Imported the board, but ${restored.failed} of its pictures could not be added.`,
                    );
                }
                if (!importCollection) return;
                try {
                  await fileIntoCollectionNamed(await library.ensureSaved(), importCollection);
                  await library.refresh();
                } catch (e) {
                  setError(
                    `Imported the board, but could not file it into “${importCollection}”. ${
                      e instanceof Error ? e.message : ''
                    }`.trim(),
                  );
                }
              }}
            >
              Import as new board
            </button>
            <button onClick={() => setImportPreview(null)}>Discard import</button>
          </section>
        )}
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
                  drawing={drawing}
                  provisional={generation.busy ? generation.activity.drawings : undefined}
                />
                {presentation && <GroupBoundaries board={presentation} />}
              </ReactFlow>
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
                  {!playerOpen && board.nodes.length > 0 && (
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
              <div
                className={`canvas-tools ${toolsOpen ? '' : 'is-collapsed'}`}
                role="toolbar"
                aria-label="Canvas tools"
              >
                {toolsOpen ? (
                  <>
                    <button
                      aria-label="Undo"
                      title="Undo (Ctrl / ⌘ Z)"
                      disabled={busy || !history.past.length}
                      onClick={() => undo()}
                    >
                      <Undo2 size={16} />
                    </button>
                    <button
                      aria-label="Redo"
                      title="Redo"
                      disabled={busy || !history.future.length}
                      onClick={() => undo(true)}
                    >
                      <Redo2 size={16} />
                    </button>
                    <span />
                    <button
                      aria-label="Zoom out"
                      title="Zoom out"
                      onClick={() => void flow.zoomOut({ duration: 200 })}
                    >
                      <ZoomOut size={16} />
                    </button>
                    <button
                      aria-label="Zoom in"
                      title="Zoom in"
                      onClick={() => void flow.zoomIn({ duration: 200 })}
                    >
                      <ZoomIn size={16} />
                    </button>
                    <button aria-label="Fit diagram" title="Fit diagram" onClick={fit}>
                      <Expand size={16} />
                    </button>
                    <button
                      aria-label="Read from top"
                      title="Read from top at 100%"
                      onClick={readingView}
                    >
                      <ArrowDownToLine size={16} />
                    </button>
                    <button
                      aria-label="Arrange downward"
                      title="Arrange downward (undoable)"
                      disabled={busy || arranging || !board}
                      onClick={() => void arrangeDownward()}
                    >
                      <ListTree size={16} />
                    </button>
                    <button
                      aria-label="Canvas colours"
                      title="Canvas look & details"
                      disabled={!board || readOnly}
                      onClick={() => navigate('/canvas/settings')}
                    >
                      <Palette size={16} />
                    </button>
                    <span />
                    <button
                      aria-label="Add a concept"
                      title="Add a concept"
                      disabled={busy || !board || board.nodes.length >= 50}
                      onClick={() => {
                        if (!board) return;
                        const id = crypto.randomUUID();
                        const x = Math.min(...Object.values(board.positions).map((p) => p.x), 24);
                        const y = board.nodes.length
                          ? Math.max(
                              ...board.nodes.map(
                                (node) => (board.positions[node.id]?.y ?? 0) + nodeHeight(node),
                              ),
                            ) + ROW_GAP
                          : 24;
                        commit({
                          ...board,
                          nodes: [
                            ...board.nodes,
                            {
                              id,
                              label: 'New concept',
                              icon: 'lightbulb',
                              summary: 'Add a short description.',
                              explanation:
                                'Describe this concept and how it connects to the diagram.',
                              kind: 'step',
                            },
                          ],
                          positions: { ...board.positions, [id]: { x, y } },
                        });
                        selectNode(id);
                      }}
                    >
                      <Plus size={17} />
                    </button>
                    <span />
                    <button
                      aria-label="Hide canvas tools"
                      title="Tuck the tools away"
                      aria-expanded
                      onClick={() => setToolsOpen(false)}
                    >
                      <ChevronsRight size={16} />
                    </button>
                  </>
                ) : (
                  <button
                    aria-label="Show canvas tools"
                    title="Undo, zoom, fit and more"
                    aria-expanded={false}
                    onClick={() => setToolsOpen(true)}
                  >
                    <Wrench size={16} />
                  </button>
                )}
              </div>
              {showWelcome && (
                <section className="canvas-welcome" aria-label="Welcome to Opsis">
                  <div className="welcome-identity">
                    <span className="welcome-mark">
                      <BrandMark size={64} />
                    </span>
                    <span className="welcome-wordmark">
                      opsis<span>.</span>
                    </span>
                  </div>
                  <h2>See what you mean.</h2>
                  <p className="welcome-description">
                    Turn a question into a diagram you can explore.
                  </p>
                  <h3>Start with a question</h3>
                  <ul aria-label="Suggested questions">
                    {[
                      'How does a vaccine train the immune system?',
                      'What happens when I tap my card to pay?',
                      'How does the water cycle work?',
                    ].map((question) => (
                      <li key={question}>
                        <button
                          disabled={busy}
                          onClick={() => {
                            setPrompt(question);
                            focusPrompt();
                          }}
                        >
                          <span>{question}</span>
                          <ArrowUpRight size={15} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <span className="canvas-coordinate">
                OPSIS / VISUAL FIELD{' '}
                {board ? `— ${String(board.nodes.length).padStart(2, '0')} CONCEPTS` : '— 01'}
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
                {generation.review && canvasVisible && (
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
                      key={library.activeId}
                      board={board}
                      disabled={working}
                      process={process}
                      onBeat={followBeat}
                      onClose={closePlayer}
                      // Drawings change the board, so they are for the owner only.
                      {...(readOnly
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
  return (
    <ReactFlowProvider>
      <BoardWorkspace {...props} />
    </ReactFlowProvider>
  );
}
