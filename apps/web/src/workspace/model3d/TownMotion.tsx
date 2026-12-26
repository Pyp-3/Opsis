import { useEffect, useMemo, useRef } from 'react';
import type { Street, TownLayout } from './town';
import type { drawTown } from './town-view';
import { simulateTown } from './traffic';

type View = ReturnType<typeof drawTown>;

export function TownMotion({
  town,
  view,
  seconds,
}: {
  town: TownLayout;
  view: View;
  seconds: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sample = useMemo(() => simulateTown(town), [town]);
  const { traffic, network, carProgress, packetProgress } = sample(seconds);
  const { vehicles, packets } = town.spec;
  const { width, height, ratio, junctions } = view;
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const draw = (moves: Street[], progress: number, color: string, size: number) => {
      ctx.beginPath();
      for (const [a, b] of moves) {
        const [x, y] = junctions[a]!,
          [u, v] = junctions[b]!;
        const cx = x + (u - x) * progress,
          cy = y + (v - y) * progress;
        const r = ratio * size;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = ratio;
      ctx.strokeStyle = '#051528';
      ctx.stroke();
    };
    draw(traffic.cars, carProgress, '#ffc464', 3.6);
    if (packets) {
      const [x, y] = junctions[town.hub]!;
      ctx.beginPath();
      ctx.arc(x, y, 7 * ratio, 0, Math.PI * 2);
      ctx.strokeStyle = '#64ffd2';
      ctx.lineWidth = 2 * ratio;
      ctx.stroke();
      draw(network.moving, packetProgress, '#64ffd2', 2.8);
    }
  }, [
    traffic,
    network,
    carProgress,
    packetProgress,
    width,
    height,
    ratio,
    junctions,
    packets,
    town.hub,
  ]);
  return (
    <>
      <canvas
        aria-hidden="true"
        className="town-motion"
        ref={canvas}
        width={width}
        height={height}
      />
      <div className="town-stats" role="group" aria-label="Town simulation">
        {!!vehicles && (
          <span className="cars">
            {vehicles} cars · {traffic.waiting} waiting · {traffic.stranded} stranded ·{' '}
            {traffic.trips} trips
          </span>
        )}
        {!!packets && (
          <span className="packets">
            {network.delivered} delivered · {network.queued} queued · {network.dropped} dropped
          </span>
        )}
      </div>
    </>
  );
}
