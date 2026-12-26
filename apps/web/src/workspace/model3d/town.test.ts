import { expect, it } from 'vitest';
import { DEFAULT_TOWN, TOWN_SECONDS } from '@opsis/schema';
import { buildTown } from './town';
import { simulateTown } from './traffic';

it('generates bounded, repeatable buildings and a bidirectional street grid', () => {
  const spec = { ...DEFAULT_TOWN, columns: 64, rows: 64 };
  const town = buildTown(spec);
  expect(town.boxes).toHaveLength(4096);
  expect(town.streets).toHaveLength(2 * 64 * 65);
  expect(town.boxes).toEqual(buildTown(spec).boxes);
  expect(town.boxes[2]).not.toEqual(buildTown({ ...spec, seed: 43 }).boxes[2]);
  expect(
    town.boxes.every(
      ({ x, z, h, w, d }) =>
        Math.abs(x) + w / 2 < town.frame.size[0] / 2 &&
        Math.abs(z) + d / 2 < town.frame.size[2] / 2 &&
        h > 0 &&
        h <= spec.levels * 4,
    ),
  ).toBe(true);
  expect(
    town.streets.every(([a, b]) => town.links[a]!.includes(b) && town.links[b]!.includes(a)),
  ).toBe(true);
});
const busy = { ...DEFAULT_TOWN, columns: 6, rows: 4, vehicles: 80, packets: 12, capacity: 1 };
it('scrubs reproducibly, obeys signals and routes around cuts, without teleporting cars or losing packets', () => {
  const town = buildTown({ ...busy, crossings: 'bridge' });
  const sample = simulateTown(town);
  expect(town.cuts).toHaveLength(4);
  const at = sample(7.5);
  expect(at.traffic.waiting).toBeGreaterThan(0);
  expect(at.traffic.trips).toBeGreaterThan(0);
  expect(at.traffic.stranded).toBe(0);
  expect(at.network.queued).toBeGreaterThan(0);
  expect(at.network.delivered).toBeGreaterThan(0);
  let prev = sample(0).traffic.cars;
  for (let step = 0; step < 96; step++) {
    const { traffic, network } = sample(step / 4);
    expect(network.delivered + network.queued + network.moving.length + network.dropped).toBe(
      (step + 1) * busy.packets,
    );
    expect(traffic.cars.length).toBe(busy.vehicles);
    const incoming = new Set<number>();
    for (const [i, [a, b]] of traffic.cars.entries()) {
      if (step % 2 === 0 && step) expect(a).toBe(prev[i]![1]);
      if (a === b) continue;
      expect(town.links[a]).toContain(b);
      expect(incoming.has(b)).toBe(false);
      incoming.add(b);
    }
    prev = traffic.cars;
    for (const [a, b] of network.moving) expect(town.links[a]).toContain(b);
  }
  expect(sample(7.5)).toEqual(at);
  expect(simulateTown(buildTown({ ...busy, crossings: 'bridge' }))(7.5)).toEqual(at);
});
it('link capacity changes throughput and closing the last crossing partitions both systems', () => {
  const end = (patch: Partial<typeof busy>) =>
    simulateTown(buildTown({ ...busy, ...patch }))(TOWN_SECONDS);
  const open = end({});
  expect(end({ capacity: 8 }).network.delivered).toBeGreaterThan(open.network.delivered);
  expect(open.network.dropped).toBe(0);
  const closed = end({ crossings: 'closed' });
  expect(closed.traffic.stranded).toBe(busy.vehicles);
  expect(closed.traffic.trips).toBe(0);
  expect(closed.network.dropped).toBeGreaterThan(0);
  expect(closed.network.delivered).toBeGreaterThan(0);
  expect(open.network.moving).toHaveLength(0);
  expect(open.network.queued + open.network.delivered).toBe(96 * busy.packets);
  const idle = end({ vehicles: 0, packets: 0 });
  expect(idle.traffic.cars).toHaveLength(0);
  expect(idle.network.delivered).toBe(0);
});

it('conserves every packet and driver at the grid and traffic limits', () => {
  for (const size of [1, 64]) {
    const town = buildTown({
      ...DEFAULT_TOWN,
      columns: size,
      rows: size,
      packets: 16,
      vehicles: 256,
      capacity: 8,
      seed: 999999,
      crossings: 'bridge',
    });
    const last = simulateTown(town)(TOWN_SECONDS);
    expect(last.network.delivered + last.network.queued).toEqual(16 * 4 * TOWN_SECONDS);
    expect(last.traffic.cars).toHaveLength(256);
    expect(last.traffic.stranded).toBe(0);
  }
});
