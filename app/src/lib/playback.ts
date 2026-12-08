// Odtwarzanie Nagrań: pozycje Celów na Planie w dowolnej chwili, z interpolacją między próbkami.
import type { PlaybackSample } from "./types";

export interface Point {
  x: number;
  y: number;
}

const MAX_MATCH_CM = 100; // dalej niż 1 m w 0,5 s to inny Cel
const MAX_GAP_MS = 1000; // dłuższa przerwa między próbkami = brak danych

function planPoints(sample: PlaybackSample): Point[] {
  return sample[1].filter((t) => t[0] !== null && t[1] !== null).map((t) => ({ x: t[0]!, y: t[1]! }));
}

/** Indeks ostatniej próbki z czasem <= t albo -1. */
function indexAt(samples: PlaybackSample[], t: number): number {
  let lo = 0, hi = samples.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][0] <= t) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export function positionsAt(samples: PlaybackSample[], t: number): Point[] {
  const i = indexAt(samples, t);
  if (i < 0) return [];
  const a = samples[i];
  const next = samples[i + 1];
  const from = planPoints(a);

  if (!next) return t - a[0] <= MAX_GAP_MS / 2 ? from : [];
  if (next[0] - a[0] > MAX_GAP_MS) return t - a[0] <= MAX_GAP_MS / 2 ? from : [];

  const to = planPoints(next);
  const k = (t - a[0]) / (next[0] - a[0]);
  const used = new Set<number>();
  return from.map((p) => {
    let best = -1, bestD = MAX_MATCH_CM;
    to.forEach((q, j) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (!used.has(j) && d <= bestD) {
        best = j;
        bestD = d;
      }
    });
    if (best < 0) return p;
    used.add(best);
    const q = to[best];
    return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
  });
}

/** Granice czasu Nagrania [start, koniec] w ms. */
export function timeSpan(samples: PlaybackSample[]): [number, number] {
  if (samples.length === 0) return [0, 0];
  return [samples[0][0], samples[samples.length - 1][0]];
}
