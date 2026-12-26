import { TOWN_SECONDS } from '@opsis/schema';
import { sequence, type Street, type TownLayout } from './town';

/** Breadth-first tree. Parents lead toward the root. A missing parent means a cut. */
function routes({ links }: TownLayout, root: number) {
  const parent = new Int32Array(links.length).fill(-1);
  const queue = [root];
  parent[root] = root;
  for (const at of queue) {
    for (const next of links[at]!) {
      if (parent[next] !== -1) continue;
      parent[next] = at;
      queue.push(next);
    }
  }
  return parent;
}

const carRate = 2,
  packetRate = 4;
function commuters(town: TownLayout) {
  const {
    points,
    spec: { vehicles, columns, seed },
  } = town;
  const random = sequence(seed + 1000);
  const last = points.length - 1;
  const paths = vehicles ? [0, columns, last - columns, last].map((i) => routes(town, i)) : [];
  const drivers = Array.from({ length: vehicles }, () => {
    const at = Math.floor(random() * points.length);
    const goal = (points[at]![0] <= 0 ? 1 : 0) + (random() < 0.5 ? 0 : 2);
    return { at, goal };
  });
  let trips = 0;
  return Array.from({ length: TOWN_SECONDS * carRate + 1 }, (_, tick) => {
    const cars: Street[] = [];
    const reserved = new Set<number>();
    const completed = trips;
    let waiting = 0,
      stranded = 0;
    // Alternate directions at each junction. Rotate priority for competing arrivals.
    for (let i = 0; i < vehicles; i++) {
      const index = (i + tick) % vehicles;
      const driver = drivers[index]!;
      const { at, goal } = driver;
      const next = paths[goal]![at]!;
      const horizontal = Math.abs(at - next) === 1;
      const green = (tick + (next % (columns + 1)) + Math.floor(next / (columns + 1))) % 4 < 2;
      if (next < 0) stranded++;
      else if (horizontal !== green || reserved.has(next)) waiting++;
      else if (tick < TOWN_SECONDS * carRate) {
        reserved.add(next);
        driver.at = next;
        if (paths[goal]![next] === next) {
          trips++;
          driver.goal = 3 - goal;
        }
      }
      cars[index] = [at, driver.at];
    }
    return { cars, waiting, stranded, trips: completed };
  });
}

function broadcasts(town: TownLayout) {
  const {
    hub,
    points,
    spec: { seed, packets, capacity },
  } = town;
  const random = sequence(seed + 2000);
  const parent = routes(town, hub);
  const pending: number[][] = [];
  let delivered = 0,
    dropped = 0,
    arriving = 0;
  return Array.from({ length: TOWN_SECONDS * packetRate + 1 }, (_, tick) => {
    delivered += arriving;
    arriving = 0;
    const moving: Street[] = [];
    if (tick === TOWN_SECONDS * packetRate)
      return { moving, queued: pending.length, delivered, dropped };
    for (let i = 0; i < packets; i++) {
      // Pick any destination except the transmitter itself.
      let dest = Math.floor(random() * (points.length - 1));
      if (dest >= hub) dest++;
      if (parent[dest] === -1) {
        dropped++;
        continue;
      }
      const path = [dest];
      while (dest !== hub) {
        dest = parent[dest]!;
        path.push(dest);
      }
      pending.push(path);
    }
    // Each receiver has one incoming edge in this tree. Older packets get first use.
    const load = new Map<number, number>();
    let queued = 0;
    for (const path of pending) {
      const to = path.at(-2)!;
      const count = load.get(to) ?? 0;
      if (count === capacity) {
        queued++;
        continue;
      }
      load.set(to, count + 1);
      moving.push([path.pop()!, to]);
      if (path.length === 1) arriving++;
    }
    for (let i = pending.length - 1; i >= 0; i--)
      if (pending[i]!.length === 1) pending.splice(i, 1);
    return { moving, queued, delivered, dropped };
  });
}

/** Fixed steps make time scrubbing independent of the browser's frame rate. */
export function simulateTown(town: TownLayout) {
  const traffic = commuters(town),
    network = broadcasts(town);
  return (seconds: number) => {
    const t = Math.max(0, Math.min(seconds, TOWN_SECONDS));
    return {
      traffic: traffic[Math.floor(t * carRate)]!,
      network: network[Math.floor(t * packetRate)]!,
      carProgress: (t * carRate) % 1,
      packetProgress: (t * packetRate) % 1,
    };
  };
}
