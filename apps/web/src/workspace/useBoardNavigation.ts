import { useState, useEffect, useRef } from 'react';
import { navigate } from '../router';
import type { useBoardPages } from './useBoardPages';
import type { useBoardLibrary } from './useBoardLibrary';

export function useBoardNavigation(
  library: Pick<ReturnType<typeof useBoardLibrary>, 'activeId' | 'open'>,
  { board, pageId, openPage }: ReturnType<typeof useBoardPages>,
  selected: string | null,
  onCanvas: boolean,
  selectNode: (id: string) => void,
  showCanvas: (page: string | null) => void,
) {
  const [boardTrail, setBoardTrail] = useState<
    { id: string; concept?: string | undefined; page?: string | null }[]
  >([]);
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
    showCanvas(page ?? null);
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
    if (!onCanvas || !target || !board?.nodes.some((node) => node.id === target)) return;
    pendingFocus.current = null;
    selectNode(target);
  }, [onCanvas, board, selectNode, boardTrail, startingId, pageId]);
  return { openBoard, followBoardLink, backToBoard, canGoBack: boardTrail.length > 0 };
}
