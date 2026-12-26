import { buildTown } from './town';
import { drawTown, townFrame } from './town-view';
import { TownMotion } from './TownMotion';
import { useMemo, useEffect, useRef, useState } from 'react';
import { Focus, Plus, Minus } from 'lucide-react';
import type { Solid, bounds } from './geometry';
import { paintWireframe } from './wireframe';
import type { ModelScene } from '@opsis/schema';
import { homeView, projection, renderModel } from './project';

export function ModelViewport({
  scene,
  onWireframe,
  solids,
  frame: solidFrame,
  seconds = 0,
  selected,
  select,
}: {
  scene: ModelScene;
  onWireframe?: ((enabled: boolean) => void) | undefined;
  solids: Solid[];
  seconds?: number;
  frame: ReturnType<typeof bounds>;
  selected: string | null;
  select: (id: string | null) => void;
}) {
  const town = useMemo(() => scene.town && buildTown(scene.town), [scene.town]);
  const frame = useMemo(
    () => (town ? townFrame(town.frame, solidFrame) : solidFrame),
    [town, solidFrame],
  );
  const [streets, setStreets] = useState<ReturnType<typeof drawTown>>();
  const [override, setOverride] = useState<boolean | null>(null);
  const wireframe = (!onWireframe ? override : null) ?? scene.wireframe ?? false;
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<Int16Array | null>(null);
  const home = town ? { ...homeView, pitch: 36 } : homeView;
  const [view, setView] = useState(home);
  const drag = useRef<{ x: number; y: number; pan: boolean; start: typeof view } | null>(null);
  const zoom = (factor: number) =>
    setView((v) => ({ ...v, zoom: Math.max(0.1, Math.min(15, v.zoom * factor)) }));
  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d');
    if (!context) return;
    function paint() {
      const w = element.clientWidth,
        h = element.clientHeight;
      if (!w || !h || !context) return;
      const ratio = Math.min(devicePixelRatio, Math.sqrt(1_500_000 / (w * h)));
      element.width = Math.max(1, Math.round(w * ratio));
      element.height = Math.max(1, Math.round(h * ratio));
      const camera = projection(solids, view, element.width, element.height, frame);
      if (town) setStreets(drawTown(context, town, camera, wireframe, ratio));
      hit.current = null;
      if (solids.length) {
        const image = context.createImageData(element.width, element.height);
        hit.current = renderModel(solids, view, image, selected, frame);
        if (wireframe) paintWireframe(context, solids, camera.project, selected, ratio);
        else if (town) {
          // putImageData clears the background, so composite shaded parts separately.
          const layer = document.createElement('canvas');
          layer.width = image.width;
          layer.height = image.height;
          layer.getContext('2d')?.putImageData(image, 0, 0);
          context.drawImage(layer, 0, 0);
        } else context.putImageData(image, 0, 0);
      }
    }
    paint();
    let w0 = element.clientWidth,
      h0 = element.clientHeight;
    const observer = new ResizeObserver(() => {
      if (element.clientWidth !== w0 || element.clientHeight !== h0) {
        w0 = element.clientWidth;
        h0 = element.clientHeight;
        paint();
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [solids, selected, view, frame, wireframe, town]);
  return (
    <div className="model-viewport">
      <canvas
        aria-label="3D model viewport"
        ref={canvas}
        onWheel={(e) => zoom(Math.exp(-e.deltaY * 0.001))}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            pan: e.shiftKey || e.button === 1,
            start: view,
          };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const { start, pan, x, y } = drag.current;
          const dx = e.clientX - x,
            dy = e.clientY - y;
          if (Math.hypot(dx, dy) < 3) return;
          setView(
            pan
              ? {
                  ...start,
                  x: start.x + dx / e.currentTarget.clientWidth,
                  y: start.y + dy / e.currentTarget.clientHeight,
                }
              : {
                  ...start,
                  yaw: start.yaw - dx * 0.48,
                  pitch: Math.min(90, Math.max(-90, start.pitch + dy * 0.48)),
                },
          );
        }}
        onPointerUp={(e) => {
          const start = drag.current;
          drag.current = null;
          if (!start || start.pan || Math.hypot(e.clientX - start.x, e.clientY - start.y) > 3)
            return;
          const el = e.currentTarget,
            r = el.getBoundingClientRect();
          const x = Math.floor(((e.clientX - r.left) * el.width) / r.width),
            y = Math.floor(((e.clientY - r.top) * el.height) / r.height);
          select(solids[hit.current?.[y * el.width + x] ?? -1]?.part.id ?? null);
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      />
      {town &&
        streets &&
        streets.junctions.length === town.points.length &&
        !!(town.spec.vehicles || town.spec.packets) && (
          <TownMotion town={town} view={streets} seconds={seconds} />
        )}
      <div className="model-views" role="group" aria-label="Camera">
        <button
          aria-pressed={wireframe}
          onClick={() => (onWireframe ? onWireframe(!wireframe) : setOverride(!wireframe))}
        >
          Wireframe
        </button>
        <button title="Fit model" aria-label="Fit model" onClick={() => setView(home)}>
          <Focus size={16} />
        </button>
        <button aria-label="Zoom model out" onClick={() => zoom(0.8)}>
          <Minus size={16} />
        </button>
        <button aria-label="Zoom model in" onClick={() => zoom(1.25)}>
          <Plus size={16} />
        </button>
        <button onClick={() => setView({ ...homeView, yaw: 0, pitch: 0 })}>Front</button>
        <button onClick={() => setView({ ...homeView, yaw: 90, pitch: 0 })}>Side</button>
        <button onClick={() => setView({ ...homeView, yaw: 0, pitch: 90 })}>Top</button>
      </div>
      <p className="model-hint">
        {town
          ? town.boxes.length +
            ' buildings · ' +
            town.spec.columns +
            ' × ' +
            town.spec.rows +
            ' blocks · Drag to orbit'
          : solids.length
            ? 'Drag to orbit · Shift-drag to pan · Scroll to zoom'
            : 'Add a solid to start building'}
      </p>
    </div>
  );
}
