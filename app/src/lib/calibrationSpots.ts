// Prowadzenie przez Kalibrację: gdzie stanąć (pinezki) i jak dokładnie wyszło po korekcie.
import { inMask, rectBounds, toPlan, withAnchors, type Correspondence, type Layout, type Pose } from "@shared/geometry.ts";

type P = { x: number; y: number };

const GRID_CM = 20;
const WALL_CM = 30; // pinezka co najmniej tyle od ściany
const FURNITURE_CM = 15; // i tyle od mebla
const FOV_DEG = 55; // trochę węziej niż ±60° radaru, żeby na brzegach nie gubił
const MIN_DIST_CM = 80;
const MAX_DIST_CM = 550;

const onFurniture = (layout: Pick<Layout, "furniture">, p: P) =>
  layout.furniture.some((f) => {
    const b = rectBounds(f);
    return p.x > b.minX - FURNITURE_CM && p.x < b.maxX + FURNITURE_CM && p.y > b.minY - FURNITURE_CM && p.y < b.maxY + FURNITURE_CM;
  });

/** Miejsca, w które radar na pewno patrzy: w pokoju, poza meblami, w polu widzenia. */
function candidates(layout: Pick<Layout, "outline" | "furniture">, radar: P, headingDeg: number): P[] {
  if (!layout.outline.length) return [];
  const bs = layout.outline.map(rectBounds);
  const minX = Math.min(...bs.map((b) => b.minX)), maxX = Math.max(...bs.map((b) => b.maxX));
  const minY = Math.min(...bs.map((b) => b.minY)), maxY = Math.max(...bs.map((b) => b.maxY));
  const h = (headingDeg * Math.PI) / 180;
  const dir = { x: Math.sin(h), y: -Math.cos(h) };
  const cosFov = Math.cos((FOV_DEG * Math.PI) / 180);
  const out: P[] = [];
  for (let x = Math.ceil(minX / GRID_CM) * GRID_CM; x <= maxX; x += GRID_CM) {
    for (let y = Math.ceil(minY / GRID_CM) * GRID_CM; y <= maxY; y += GRID_CM) {
      const p = { x, y };
      if (!inMask(layout.outline, x, y, -WALL_CM) || onFurniture(layout, p)) continue;
      const vx = x - radar.x, vy = y - radar.y;
      const d = Math.hypot(vx, vy);
      if (d < MIN_DIST_CM || d > MAX_DIST_CM) continue;
      if ((vx * dir.x + vy * dir.y) / d < cosFov) continue;
      out.push(p);
    }
  }
  return out;
}

/**
 * n pinezek rozrzuconych po pokoju: pierwsza najbliżej radaru, każda kolejna
 * jak najdalej od już wybranych (blisko, daleko, oba boki, środek).
 */
export function suggestSpots(layout: Pick<Layout, "outline" | "furniture">, radar: P, headingDeg: number, n = 5): P[] {
  const cand = candidates(layout, radar, headingDeg);
  if (!cand.length) return [];
  const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
  const chosen: P[] = [cand.reduce((best, c) => (dist(c, radar) < dist(best, radar) ? c : best))];
  while (chosen.length < n) {
    let best: P | null = null, bestD = -1;
    for (const c of cand) {
      const d = Math.min(...chosen.map((s) => dist(c, s)));
      if (d > bestD) { best = c; bestD = d; }
    }
    if (!best || bestD < GRID_CM) break;
    chosen.push(best);
  }
  return chosen;
}

/** „Przy »Łóżko«, 2,4 m od radaru”: żeby było wiadomo, gdzie stanąć. */
export function describeSpot(p: P, layout: Pick<Layout, "furniture">, radar: P): string {
  let near: { label: string; d: number } | null = null;
  for (const f of layout.furniture) {
    const b = rectBounds(f);
    const d = Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minY - p.y, 0, p.y - b.maxY));
    if (d < 120 && (!near || d < near.d)) near = { label: f.label, d };
  }
  const m = (Math.hypot(p.x - radar.x, p.y - radar.y) / 100).toFixed(1).replace(".", ",");
  return near ? `Przy „${near.label}”, ${m} m od radaru` : `${m} m od radaru`;
}

/**
 * Uczciwa dokładność po korekcie: każdy Punkt kontrolny przewidujemy z pozostałych
 * (bez jego własnej Kotwicy) i liczymy średni błąd kwadratowy w cm.
 */
export function looErrorCm(pose: Pose, points: Correspondence[]): number | null {
  if (points.length < 3) return null;
  const rigid: Pose = { tx: pose.tx, ty: pose.ty, theta: pose.theta, mirrored: pose.mirrored };
  let sum = 0;
  points.forEach((p, i) => {
    const others = points.filter((_, j) => j !== i);
    const [x, y] = toPlan(withAnchors(rigid, others), p.radar.x, p.radar.y);
    sum += (x - p.plan.x) ** 2 + (y - p.plan.y) ** 2;
  });
  return Math.sqrt(sum / points.length);
}
