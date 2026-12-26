// Podsumowania Mapy cieplnej: przy którym meblu najczęściej ktoś był i o jakich godzinach.
import type { Layout } from "@shared/geometry.ts";

const NEAR_CM = 80; // kratka liczy się do mebla, jeśli jest najwyżej tyle od jego krawędzi

type Heat = { cell: number; cells: { cx: number; cy: number; n: number }[] };

function distToRect(px: number, py: number, r: { x: number; y: number; w: number; h: number; rot: number }) {
  // obrót o 90/270 zamienia boki (obrót wokół środka)
  const swap = Math.round(((r.rot % 180) + 180) % 180) === 90;
  const w = swap ? r.h : r.w, h = swap ? r.w : r.h;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const dx = Math.max(Math.abs(px - cx) - w / 2, 0);
  const dy = Math.max(Math.abs(py - cy) - h / 2, 0);
  return Math.hypot(dx, dy);
}

export function hotspot(layout: Pick<Layout, "furniture">, heat: Heat): { label: string; share: number } | null {
  const total = heat.cells.reduce((s, c) => s + c.n, 0);
  if (!total || !layout.furniture.length) return null;
  const sums = new Map<number, number>();
  for (const c of heat.cells) {
    const px = (c.cx + 0.5) * heat.cell, py = (c.cy + 0.5) * heat.cell;
    let best = -1, bestD = NEAR_CM;
    layout.furniture.forEach((f, i) => {
      const d = distToRect(px, py, f);
      if (d <= bestD) { best = i; bestD = d; }
    });
    if (best >= 0) sums.set(best, (sums.get(best) ?? 0) + c.n);
  }
  let top = -1, topN = 0;
  sums.forEach((n, i) => { if (n > topN) { top = i; topN = n; } });
  if (top < 0) return null;
  return { label: layout.furniture[top].label, share: Math.round((topN / total) * 100) / 100 };
}

export function peakHours(hours: { h: number; n: number }[], span = 3): string | null {
  if (!hours.some((x) => x.n > 0)) return null;
  const byHour = new Array(24).fill(0);
  hours.forEach(({ h, n }) => { byHour[((h % 24) + 24) % 24] += n; });
  let best = 0, bestN = -1;
  for (let start = 0; start < 24; start++) {
    let n = 0;
    for (let k = 0; k < span; k++) n += byHour[(start + k) % 24];
    if (n > bestN) { best = start; bestN = n; }
  }
  return `${best}–${(best + span) % 24}`;
}
