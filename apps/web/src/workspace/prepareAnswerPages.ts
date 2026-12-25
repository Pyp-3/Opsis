import {
  addBoardPage,
  updateBoardPage,
  withBoardPage,
  boardPages,
  MAX_BOARD_PAGES,
  type BoardDocument,
} from '@opsis/schema';
import { newPageId } from './BoardPages';
import type { useBoardPages } from './useBoardPages';
import type { useBoardHistory } from './useBoardHistory';

export function prepareAnswerPages(
  pages: ReturnType<typeof useBoardPages>,
  boardHistory: Pick<ReturnType<typeof useBoardHistory>, 'commit' | 'travel'>,
  goToPage: (id: string | null, direction?: 'next') => void,
  startNewPage: boolean,
  mentioned: string[],
) {
  const { pageId, boardRef } = pages;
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

  // The answer goes to the page it was asked from, even if the reader turns the page, or to
  // a new page after it.
  const sourcePage = pageId;
  const whole = pages.documentRef.current;
  const newPage = startNewPage && whole ? newPageId() : null;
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

  // On a board with several pages the agent gets an index of them, the pages this message
  // names with @page in full, and may ask to read others.
  const boardNow = pages.documentRef.current;
  const answerPage = newPage ?? sourcePage;
  const pageContext =
    boardNow && answerPage && boardPages(boardNow).length > 1
      ? { document: boardNow, current: answerPage, mentions: mentioned }
      : undefined;
  const rollback = () => {
    // A new page the answer never filled is taken away again.
    if (added && pages.documentRef.current === added) {
      boardHistory.travel();
      goToPage(sourcePage);
    }
  };
  return { newPage, previous, place, pageContext, rollback };
}
