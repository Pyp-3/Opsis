import { shadedSurfaces } from './lighting';
import { pose } from './motion';
import { useModelCamera } from './useModelCamera';
import { buildTown } from './town';
import { drawTown, townFrame } from './town-view';
import { TownMotion } from './TownMotion';
import { useMemo, useEffect, useRef, useState } from 'react';
import { Focus, Plus, Minus, ScanSearch } from 'lucide-react';
import { type Solid, bounds } from './geometry';
import { paintWireframe } from './wireframe';
import { type ModelScene, EARTH_GRAVITY } from '@opsis/schema';
import { deform } from './elasticity';
import { contactLoad, unresolved } from './impacts';
import { homeView, projection, renderModel } from './project';

export function ModelViewport({
  scene,
  onWireframe,
  solids: rest,
  frame: solidFrame,
  seconds = 0,
  deformationScale = 1,
  selected,
  select,
}: {
  scene: ModelScene;
  onWireframe?: ((enabled: boolean) => void) | undefined;
  solids: Solid[];
  seconds?: number;
  deformationScale?: number;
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
  const surfaces = useMemo(
    () => (wireframe ? rest : shadedSurfaces(rest, scene.parts)),
    [rest, wireframe, scene.parts],
  );
  const solids = useMemo(() => {
    const posed = pose(surfaces, seconds);
    if (!deformationScale || !posed.some((s) => s.part.elasticity)) return posed;
    return posed.map((s) =>
      s.part.elasticity && !unresolved(s, seconds)
        ? deform(s, scene.gravity ?? EARTH_GRAVITY, contactLoad(s, seconds), deformationScale)
        : s,
    );
  }, [surfaces, seconds, scene.gravity, deformationScale]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const hit = useRef<Int16Array | null>(null);
  const home = town ? { ...homeView, pitch: 36 } : homeView;
  const { view, setView, zoom, reset, preset, controls } = useModelCamera(
    canvas,
    home,
    (clientX, clientY, camera) => {
      const el = canvas.current!,
        r = el.getBoundingClientRect();
      const x = Math.floor(((clientX - r.left) * el.width) / r.width),
        y = Math.floor(((clientY - r.top) * el.height) / r.height);
      if (x < 0 || y < 0 || x >= el.width || y >= el.height) return;
      // Line drawings need a depth buffer only when picking. Reuse the same
      // triangle visibility rules as shaded surfaces, including holes.
      if (wireframe && solids.length && !hit.current)
        hit.current = renderModel(solids, camera, new ImageData(el.width, el.height), null, frame);
      select(solids[hit.current?.[y * el.width + x] ?? -1]?.part.id ?? null);
    },
  );
  const active = solids.find((s) => s.part.id === selected && s.faces.length);
  function frameSelected() {
    if (!active || !canvas.current) return;
    const { width, height } = canvas.current;
    const target = bounds([active]);
    const atHome = { ...view, zoom: 1, x: 0, y: 0 };
    const { pixels } = projection(solids, atHome, width, height, frame);
    const desired = projection([active], atHome, width, height, target).pixels;
    const close = { ...atHome, zoom: Math.min(40, desired / pixels) };
    const [x, y] = projection(solids, close, width, height, frame).project(target.center);
    setView({ ...close, x: 0.5 - x / width, y: 0.5 - y / height });
  }
  useEffect(() => {
    const element = canvas.current!;
    const context = element.getContext('2d');
    if (!context) return;
    function paint() {
      const w = element.clientWidth,
        h = element.clientHeight;
      if (!w || !h || !context) return;
      // Supersample shaded edges on low-DPI displays. Bound buffer size on large monitors.
      const ratio = Math.min(
        wireframe || !solids.length ? devicePixelRatio : Math.max(2, devicePixelRatio),
        Math.sqrt(2_000_000 / (w * h)),
      );
      element.width = Math.max(1, Math.round(w * ratio));
      element.height = Math.max(1, Math.round(h * ratio));
      const camera = projection(solids, view, element.width, element.height, frame);
      if (town) setStreets(drawTown(context, town, camera, wireframe, ratio));
      hit.current = null;
      if (wireframe) paintWireframe(context, solids, camera.project, selected, ratio);
      else if (solids.length) {
        const image = context.createImageData(element.width, element.height);
        hit.current = renderModel(solids, view, image, selected, frame);
        if (town) {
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
        tabIndex={0}
        aria-description="Arrow keys orbit. Shift and arrows pan. Plus and minus zoom. Home fits the model."
        {...controls}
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
        <button title="Fit model" aria-label="Fit model" onClick={reset}>
          <Focus size={16} />
        </button>
        {active && (solids.length > 1 || town) && (
          <button
            title="Frame selected part"
            aria-label="Frame selected part"
            onClick={frameSelected}
          >
            <ScanSearch size={16} />
          </button>
        )}
        <button aria-label="Zoom model out" onClick={() => zoom(0.8)}>
          <Minus size={16} />
        </button>
        <button aria-label="Zoom model in" onClick={() => zoom(1.25)}>
          <Plus size={16} />
        </button>
        <button
          title="Isometric"
          onClick={() => preset(45, (Math.atan(1 / Math.sqrt(2)) * 180) / Math.PI)}
        >
          Iso
        </button>
        <button onClick={() => preset(0, 0)}>Front</button>
        <button onClick={() => preset(90, 0)}>Side</button>
        <button onClick={() => preset(0, 90)}>Top</button>
      </div>
      <p className={town ? 'model-hint town-hint' : 'model-hint'}>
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
