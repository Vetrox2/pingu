// Geometria wspólna dla Edge Functions i aplikacji (app importuje ten plik).
// Bez zależności od Deno ani przeglądarki.
//
// Układ Planu: cm, oś x w prawo, oś y w dół (jak na ekranie).
// Układ radaru (LD2450): mm, y = odległość przed radarem, x = w poprzek.
// Pozycja na Planie = t + R(theta) * local, gdzie
//   local = ((mirrored ? -x : x) / 10, -y / 10)   [cm, radar "patrzy w górę" ekranu]
//   R(theta) = [[cos, -sin], [sin, cos]]           [obrót zgodny z ruchem wskazówek na ekranie]
// heading 0° = radar patrzy w górę Planu, 90° = w prawo.

export interface Rect {
  id?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number; // stopnie, obrót wokół (x, y) zgodnie z ruchem wskazówek zegara
}

export interface Furniture extends Rect {
  kind: string;
  label: string;
}

export interface Layout {
  outline: Rect[];
  furniture: Furniture[];
}

/** Kotwica Kalibracji: tu (po sztywnym przeliczeniu) radar widzi Cel, a o (dx, dy) obok stał naprawdę. */
export interface Anchor {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export interface Pose {
  tx: number;
  ty: number;
  theta: number;
  mirrored: boolean;
  /** Poprawki z Punktów kontrolnych: odczyt w punkcie trafia dokładnie w stuknięte miejsce, pomiędzy płynnie. */
  anchors?: Anchor[];
}

export interface Correspondence {
  radar: { x: number; y: number }; // mm
  plan: { x: number; y: number }; // cm
}

export interface FitResult {
  pose: Pose;
  rmsCm: number;
  residualsCm: number[];
}

export const MASK_MARGIN_CM = 20;

export function toLocal(xMm: number, yMm: number, mirrored: boolean): [number, number] {
  return [((mirrored ? -xMm : xMm) / 10), -yMm / 10];
}

function toPlanRigid(pose: Pose, xMm: number, yMm: number): [number, number] {
  const [lx, ly] = toLocal(xMm, yMm, pose.mirrored);
  const c = Math.cos(pose.theta);
  const s = Math.sin(pose.theta);
  return [pose.tx + c * lx - s * ly, pose.ty + s * lx + c * ly];
}

/**
 * Poprawka w punkcie Planu: średnia poprawek Kotwic ważona 1/odległość² (IDW).
 * W samej Kotwicy daje jej poprawkę, daleko od wszystkich ich średnią.
 */
function anchorCorrection(anchors: Anchor[], x: number, y: number): [number, number] {
  let sw = 0, sx = 0, sy = 0;
  for (const a of anchors) {
    const d2 = (a.x - x) ** 2 + (a.y - y) ** 2;
    if (d2 < 1) return [a.dx, a.dy];
    const w = 1 / d2;
    sw += w;
    sx += w * a.dx;
    sy += w * a.dy;
  }
  return [sx / sw, sy / sw];
}

export function toPlan(pose: Pose, xMm: number, yMm: number): [number, number] {
  const [px, py] = toPlanRigid(pose, xMm, yMm);
  if (!pose.anchors?.length) return [px, py];
  const [dx, dy] = anchorCorrection(pose.anchors, px, py);
  return [px + dx, py + dy];
}

/** Dokłada do sztywnej pozy Kotwice z Punktów kontrolnych (radar w mm, Plan w cm). */
export function withAnchors(pose: Pose, points: Correspondence[]): Pose {
  const rigid: Pose = { tx: pose.tx, ty: pose.ty, theta: pose.theta, mirrored: pose.mirrored };
  const anchors = points.map((p) => {
    const [x, y] = toPlanRigid(rigid, p.radar.x, p.radar.y);
    return { x, y, dx: p.plan.x - x, dy: p.plan.y - y };
  });
  return anchors.length ? { ...rigid, anchors } : rigid;
}

/** Poza z zapisanej Kalibracji (wiersz z bazy albo z API), razem z Kotwicami. */
export function poseFromCalibration(cal: {
  tx_cm: number;
  ty_cm: number;
  theta_rad: number;
  mirrored: boolean;
  points?: Correspondence[] | null;
}): Pose {
  return withAnchors({ tx: cal.tx_cm, ty: cal.ty_cm, theta: cal.theta_rad, mirrored: cal.mirrored }, cal.points ?? []);
}

export function poseFromHeading(radarX: number, radarY: number, headingDeg: number, mirrored = false): Pose {
  return { tx: radarX, ty: radarY, theta: (headingDeg * Math.PI) / 180, mirrored };
}

export function rectBounds(r: Rect) {
  const a = (r.rot * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const corners: [number, number][] = [[0, 0], [r.w, 0], [r.w, r.h], [0, r.h]];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [dx, dy] of corners) {
    const x = r.x + c * dx - s * dy;
    const y = r.y + s * dx + c * dy;
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  return { minX, minY, maxX, maxY };
}

/** Czy punkt leży w Obrysie (sumie prostokątów) poszerzonym o margines. Pusty Obrys = brak Maski. */
export function inMask(outline: Rect[], px: number, py: number, marginCm = MASK_MARGIN_CM): boolean {
  if (outline.length === 0) return true;
  return outline.some((r) => {
    const b = rectBounds(r);
    return px >= b.minX - marginCm && px <= b.maxX + marginCm &&
      py >= b.minY - marginCm && py <= b.maxY + marginCm;
  });
}

function angleDiff(a: number, b: number): number {
  const d = Math.atan2(Math.sin(a - b), Math.cos(a - b));
  return Math.abs(d);
}

function fitOne(points: Correspondence[], radarPos: { x: number; y: number }, mirrored: boolean): FitResult {
  // Pary: początek układu radaru -> zaznaczona pozycja Radaru (waga 2) + Punkty kontrolne (waga 1).
  const pairs = [
    { a: [0, 0] as [number, number], b: [radarPos.x, radarPos.y] as [number, number], w: 2 },
    ...points.map((p) => ({ a: toLocal(p.radar.x, p.radar.y, mirrored), b: [p.plan.x, p.plan.y] as [number, number], w: 1 })),
  ];
  const W = pairs.reduce((s, p) => s + p.w, 0);
  const ax = pairs.reduce((s, p) => s + p.w * p.a[0], 0) / W;
  const ay = pairs.reduce((s, p) => s + p.w * p.a[1], 0) / W;
  const bx = pairs.reduce((s, p) => s + p.w * p.b[0], 0) / W;
  const by = pairs.reduce((s, p) => s + p.w * p.b[1], 0) / W;

  let dot = 0, cross = 0;
  for (const p of pairs) {
    const pax = p.a[0] - ax, pay = p.a[1] - ay;
    const pbx = p.b[0] - bx, pby = p.b[1] - by;
    dot += p.w * (pbx * pax + pby * pay);
    cross += p.w * (pby * pax - pbx * pay);
  }
  const theta = Math.atan2(cross, dot);
  const c = Math.cos(theta), s = Math.sin(theta);
  const pose: Pose = { tx: bx - (c * ax - s * ay), ty: by - (s * ax + c * ay), theta, mirrored };

  const residualsCm = points.map((p) => {
    const [px, py] = toPlan(pose, p.radar.x, p.radar.y);
    return Math.hypot(px - p.plan.x, py - p.plan.y);
  });
  const rmsCm = residualsCm.length
    ? Math.sqrt(residualsCm.reduce((s, r) => s + r * r, 0) / residualsCm.length)
    : 0;
  return { pose, rmsCm, residualsCm };
}

/**
 * Dopasowanie Kalibracji: obrót + przesunięcie (skala stała), osobno dla zwykłej i odbitej osi x radaru.
 * Wybiera wariant o mniejszym błędzie; przy remisie ten bliższy kierunkowi podanemu przez użytkownika.
 */
export function fitPose(points: Correspondence[], radarPos: { x: number; y: number }, headingDeg: number): FitResult {
  if (points.length === 0) {
    return { pose: poseFromHeading(radarPos.x, radarPos.y, headingDeg), rmsCm: 0, residualsCm: [] };
  }
  const heading = (headingDeg * Math.PI) / 180;
  const normal = fitOne(points, radarPos, false);
  const mirrored = fitOne(points, radarPos, true);
  if (Math.abs(normal.rmsCm - mirrored.rmsCm) < 1) {
    return angleDiff(normal.pose.theta, heading) <= angleDiff(mirrored.pose.theta, heading) ? normal : mirrored;
  }
  return normal.rmsCm < mirrored.rmsCm ? normal : mirrored;
}

/** Ocena błędu Kalibracji do pokazania użytkownikowi. */
export function fitQuality(rmsCm: number): "dobra" | "średnia" | "zła" {
  if (rmsCm < 15) return "dobra";
  if (rmsCm <= 30) return "średnia";
  return "zła";
}
