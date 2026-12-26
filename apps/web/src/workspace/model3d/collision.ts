import { unresolved } from './impacts';
import type { Solid } from './geometry';
import { motionMargin, pose } from './motion';
import { contact, possibleContact, spend, type Budget, type Contact } from './surface-contact';

type Pair = { a: string; b: string; state: Contact };
export type Contacts = { pairs: Pair[]; incomplete: boolean };
export type Scan = { pairs: (Pair & { seconds: number })[]; incomplete: boolean };

function forPairs(solids: Solid[], budget: Budget, visit: (a: Solid, b: Solid) => void) {
  try {
    for (const [i, a] of solids.entries()) {
      if (!a.faces.length) continue;
      for (let j = i + 1; j < solids.length; j++) {
        const b = solids[j]!;
        if (b.faces.length) visit(a, b);
      }
    }
  } catch (reason) {
    if (reason !== budget) throw reason;
    return false;
  }
  return true;
}

export function contactsAt(solids: Solid[], seconds: number, limit = 2_000_000): Contacts {
  const pairs: Pair[] = [];
  const budget = { remaining: limit };
  const complete = forPairs(pose(solids, seconds), budget, (a, b) => {
    const state = contact(a, b, budget);
    if (state) pairs.push({ a: a.part.id, b: b.part.id, state });
  });
  return { pairs, incomplete: !complete || solids.some((s) => unresolved(s, seconds)) };
}

// Search earliest intervals first. A separating axis wider than both motion
// margins proves that the surfaces cannot meet anywhere in that interval.
// A grazing event below the time resolution is unresolved, never a clearance.
export function scanMotion(solids: Solid[], duration: number, limit = 8_000_000): Scan {
  const budget = { remaining: limit };
  const pairs: Scan['pairs'] = [];
  let uncertain = false;
  const complete = forPairs(solids, budget, (a, b) => {
    const pair = { a: a.part.id, b: b.part.id };
    const initial = contact(a, b, budget);
    if (initial) {
      pairs.push({ ...pair, state: initial, seconds: 0 });
      return;
    }
    if (!a.part.joint && !b.part.joint) return;
    const impact = a.impact?.events.find(
      (event) => event.other === b.part.id && event.seconds <= duration,
    );
    if (impact) {
      pairs.push({ ...pair, state: 'contact', seconds: impact.seconds });
      return;
    }
    let possible = Infinity;
    const at = (seconds: number) => {
      spend(budget, a.faces.length + b.faces.length);
      const [one, two] = pose([a, b], seconds) as [Solid, Solid];
      return contact(one, two, budget);
    };
    function search(lo: number, hi: number, depth: number): boolean {
      spend(budget, a.faces.length + b.faces.length);
      const mid = (lo + hi) / 2;
      const [left, right] = pose([a, b], mid) as [Solid, Solid];
      const pad = motionMargin(a, lo, hi) + motionMargin(b, lo, hi);
      if (!possibleContact(left, right, pad, budget)) return false;
      if (depth < 26 && hi - lo > 1e-8)
        return search(lo, mid, depth + 1) || search(mid, hi, depth + 1);
      for (const t of [lo, mid, hi]) {
        let state = at(t);
        if (state) {
          // The first sampled hit can be a few microns inside the other
          // body. Refine this bracket so seeking the hit shows tangency.
          let lower = lo,
            seconds = t;
          for (let i = 0; state === 'overlap' && i < 32; i++) {
            const trial = (lower + seconds) / 2;
            if (trial === lower || trial === seconds) break;
            const hit = at(trial);
            if (hit) {
              seconds = trial;
              state = hit;
            } else lower = trial;
          }
          pairs.push({ ...pair, state, seconds });
          if (t - possible > 1e-5) uncertain = true;
          return true;
        }
      }
      possible = Math.min(possible, lo);
      return false;
    }
    if (!search(0, duration, 0) && Number.isFinite(possible)) uncertain = true;
  });
  return {
    pairs: pairs.sort((a, b) => a.seconds - b.seconds),
    incomplete: !complete || uncertain || solids.some((s) => unresolved(s, duration)),
  };
}
