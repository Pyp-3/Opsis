import { useCallback, useRef, useEffect } from 'react';
import { getViewportForBounds, type useReactFlow } from '@xyflow/react';
import { readingViewport, NODE_HEIGHT } from './geometry';
import { NODE_WIDTH } from './model';
import { canvasContentBounds } from './canvas-footprints';
import type { useBoardPages } from './useBoardPages';

export function useCanvasViewport(
  flow: ReturnType<typeof useReactFlow>,
  { board, boardRef, pageId }: ReturnType<typeof useBoardPages>,
  boardId: string,
  onCanvas: boolean,
) {
  const readingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const standaloneDrawing = !board?.nodes.length && !!board?.drawings?.length;

  useEffect(() => {
    if (!onCanvas) return;
    const timer = setTimeout(standaloneDrawing ? fit : readingView, 100);
    readingTimer.current = timer;
    return () => clearTimeout(timer);
  }, [hasBoard, standaloneDrawing, fit, boardId, pageId, readingView, onCanvas]);
  return { flow, fit, readingView };
}
