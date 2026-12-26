import {
  absoluteDrawing,
  drawingBounds,
  drawingPose,
  rotationCentre,
  visibleDrawings,
  type BoardDocument,
  type BoardDrawing,
} from '@opsis/schema';

/** The player owns time. Only moving SVG groups need a render on each sample. */
export function createDrawingClock() {
  let seconds: number | null = null;
  const listeners = new Set<() => void>();
  return {
    read: () => seconds,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(value: number | null) {
      if (seconds === value) return;
      seconds = value;
      for (const listener of listeners) listener();
    },
  };
}
export type DrawingClock = ReturnType<typeof createDrawingClock>;

/** Both SVG layers work in absolute canvas coordinates, including anchored labels. */
export function motionPivot(item: BoardDrawing) {
  const [x, y] = rotationCentre(item);
  const [dx, dy] = item.motion?.pivot ?? [0, 0];
  return { x: x + dx, y: y + dy };
}

/** Frame the sweep once. Rotations can reach their widest point between
 * keys. Enclose their pivot in a disc, and use tighter boxes for slides. */
export function drawingMotionBounds(board: BoardDocument) {
  return visibleDrawings(board).flatMap((mark) => {
    const motion = mark.motion;
    if (!motion) return [];
    const { minX, maxX, minY, maxY } = drawingBounds(mark, board.positions);
    const pivot = motionPivot(absoluteDrawing(mark, board.positions));
    const rotates = motion.keyframes.some((frame) => frame.rotation);
    const radius = Math.hypot(
      Math.max(maxX - pivot.x, pivot.x - minX),
      Math.max(maxY - pivot.y, pivot.y - minY),
    );
    return [0, ...motion.keyframes.map(({ time }) => time)].map((time) => {
      const { x, y, scale } = drawingPose(motion, time);
      return {
        x: pivot.x + x + (rotates ? -radius : minX - pivot.x) * scale,
        y: pivot.y + y + (rotates ? -radius : minY - pivot.y) * scale,
        width: (rotates ? 2 * radius : maxX - minX) * scale,
        height: (rotates ? 2 * radius : maxY - minY) * scale,
      };
    });
  });
}
