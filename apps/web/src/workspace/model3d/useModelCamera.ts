import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { homeView, zoomAt, type Camera } from './project';

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const pitch = (angle: number) => Math.min(90, Math.max(-90, angle));
type ViewEvent = PointerEvent<HTMLCanvasElement>;
const point = (e: ViewEvent): Point => ({ x: e.clientX, y: e.clientY });

export function useModelCamera(
  canvas: RefObject<HTMLCanvasElement | null>,
  home: Camera,
  pick: (x: number, y: number, view: Camera) => void,
) {
  const [view, setView] = useState(home);
  const contacts = useRef(new Map<number, Point>());
  const gesture = useRef<{ start: Point; pan: boolean; moved: boolean; view: Camera } | null>(null);
  const zoom = (factor: number) => setView((v) => zoomAt(v, factor));
  function reset() {
    setView(home);
  }
  useEffect(() => {
    const element = canvas.current!;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1;
      setView((v) =>
        zoomAt(
          v,
          Math.exp(-event.deltaY * unit * 0.0015),
          (event.clientX - rect.left) / rect.width,
          (event.clientY - rect.top) / rect.height,
        ),
      );
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [canvas]);

  function onPointerDown(e: ViewEvent) {
    if (e.button > 1 || contacts.current.size >= 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    contacts.current.set(e.pointerId, point(e));
    gesture.current = {
      start: point(e),
      pan: e.shiftKey || e.button === 1,
      moved: contacts.current.size > 1,
      view,
    };
  }
  function onPointerMove(e: ViewEvent) {
    const drag = gesture.current;
    const previous = contacts.current.get(e.pointerId);
    if (!drag || !previous) return;
    const next = point(e);
    contacts.current.set(e.pointerId, next);
    const rect = e.currentTarget.getBoundingClientRect();
    if (contacts.current.size === 2) {
      const other = Array.from(contacts.current.values()).find((p) => p !== next)!;
      const from = midpoint(previous, other),
        to = midpoint(next, other);
      const factor = Math.max(1, distance(next, other)) / Math.max(1, distance(previous, other));
      setView((v) => {
        const zoomed = zoomAt(
          v,
          factor,
          (from.x - rect.left) / rect.width,
          (from.y - rect.top) / rect.height,
        );
        return {
          ...zoomed,
          x: zoomed.x + (to.x - from.x) / rect.width,
          y: zoomed.y + (to.y - from.y) / rect.height,
        };
      });
      return;
    }
    if (distance(next, drag.start) < 3 && !drag.moved) return;
    drag.moved = true;
    const dx = next.x - drag.start.x,
      dy = next.y - drag.start.y,
      v = drag.view;
    setView(
      drag.pan
        ? { ...v, x: v.x + dx / rect.width, y: v.y + dy / rect.height }
        : { ...v, yaw: v.yaw - dx * 0.48, pitch: pitch(v.pitch + dy * 0.48) },
    );
  }
  function release(e: ViewEvent) {
    if (!contacts.current.delete(e.pointerId)) return;
    const drag = gesture.current;
    const [remaining] = contacts.current.values();
    gesture.current = remaining ? { start: remaining, view, pan: false, moved: true } : null;
    if (
      e.type === 'pointerup' &&
      drag &&
      !drag.pan &&
      !drag.moved &&
      distance(point(e), drag.start) < 3
    )
      pick(e.clientX, e.clientY, view);
  }
  function onKeyDown(e: KeyboardEvent<HTMLCanvasElement>) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    if (dx || dy)
      setView((v) =>
        e.shiftKey
          ? { ...v, x: v.x + dx / 20, y: v.y + dy / 20 }
          : { ...v, yaw: v.yaw + dx * 10, pitch: pitch(v.pitch + dy * 10) },
      );
    else if (e.key === 'Home') reset();
    else if (e.key === '+' || e.key === '=') zoom(1.25);
    else if (e.key === '-') zoom(0.8);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const preset = (yaw: number, pitch: number) => setView({ ...homeView, yaw, pitch });
  return {
    view,
    setView,
    reset,
    zoom,
    preset,
    controls: {
      onPointerDown,
      onPointerMove,
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onKeyDown,
    },
  };
}
