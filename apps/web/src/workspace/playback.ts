import { getViewportForBounds, type useReactFlow } from '@xyflow/react';
import { drawingMotionBounds } from './drawing-playback';
import { canvasContentBounds } from './canvas-footprints';
import { NODE_WIDTH, NODE_HEIGHT } from './geometry';
import type { Beat, BoardDocument } from '@opsis/schema';

export function revealed(beats: Beat[], index: number) {
  const drawings = new Set<string>();
  const nodes = new Set<string>(),
    edges = new Set<string>();
  for (const beat of beats.slice(0, index + 1)) {
    for (const id of beat.drawingIds ?? []) drawings.add(id);
    if (beat.nodeId) nodes.add(beat.nodeId);
    if (beat.edgeId) edges.add(beat.edgeId);
  }
  return { nodes, edges, drawings };
}

/**
 * What "1×" means for each way of telling the process. Speech engines' own 1.0 drags for a
 * walkthrough (their 1.5 felt like a natural 1), so the player's scale sits above them.
 */
export const PACE = { captions: 1.5, system: 1.5, natural: 1.15 } as const;

/** Silent playback holds each beat long enough to read its caption. */
export function beatDuration(text: string, speed: number) {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(2200, words * 330 + 900) / (speed * PACE.captions);
}

/**
 * The best available British English voice. Natural/online voices sound far better than
 * the robotic defaults, so they win; otherwise any en-GB voice; otherwise none (the
 * utterance still asks for en-GB so the platform can choose).
 */
export function britishVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  const british = voices.filter((voice) => /^en[-_]GB$/i.test(voice.lang));
  const score = (voice: SpeechSynthesisVoice) =>
    (/natural|neural|online|premium|enhanced/i.test(voice.name) ? 4 : 0) +
    (/google|microsoft|siri|daniel|serena|kate|libby|ryan|sonia/i.test(voice.name) ? 2 : 0) +
    (voice.localService ? 0 : 1);
  return british.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))[0] ?? null;
}

/** Both the editable and shared canvases follow the same camera and highlights. */
export function followCanvasStep(
  flow: ReturnType<typeof useReactFlow>,
  board: BoardDocument | null,
  beats: Beat[],
  index: number,
) {
  const beat = beats[index]!;
  const current = new Set(beat.drawingIds);
  const focus = index
    ? { ...revealed(beats, index), current, nodeId: beat.nodeId, edgeId: beat.edgeId }
    : null;
  const animated = beat.scene?.drawing;
  // The scene stays fully visible while its marks move. Keep the user's
  // zoom and pan when advancing between its internal keyframes.
  if (animated && beats[index - 1]?.scene?.drawing) return null;
  if (!board || (beat.scene && !animated)) return focus;
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const point = beat.nodeId ? board.positions[beat.nodeId] : undefined;
  if (animated || current.size || (!index && board.drawings?.length)) {
    const drawings = board.drawings?.filter((d) => animated || !index || current.has(d.id)) ?? [];
    const nodes = (point ? [point] : index && !animated ? [] : Object.values(board.positions)).map(
      (p) => ({
        ...p,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }),
    );
    if (animated) nodes.push(...drawingMotionBounds(board));
    const bounds = canvasContentBounds({ ...board, drawings }, nodes);
    if (bounds) {
      const canvas = document.querySelector('.blueprint');
      const height = canvas?.clientHeight || 700;
      const player = canvas?.querySelector<HTMLElement>('.process-player');
      const bottom = Math.min(height * 0.45, (player?.offsetHeight ?? 120) + 54);
      const viewport = getViewportForBounds(
        { ...bounds, width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) },
        canvas?.clientWidth || 900,
        height,
        0.1,
        1.5,
        { x: '12%', top: '12%', bottom: `${bottom}px` },
      );
      void flow.setViewport(viewport, { duration: still || animated ? 0 : 500 });
      return animated ? null : focus;
    }
  }
  if (point) {
    void flow.setCenter(point.x + NODE_WIDTH / 2, point.y + 130, {
      zoom: Math.max(0.85, flow.getZoom()),
      duration: still ? 0 : 650,
    });
  } else void flow.fitView({ padding: 0.22, duration: still ? 0 : 500, maxZoom: 1.1 });
  return focus;
}
