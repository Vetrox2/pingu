// Czysta logika przyjmowania paczek z Radaru (testowana bez bazy).
import { inMask, type Pose, type Rect, toPlan } from "./geometry.ts";

export type RawTarget = [number, number, number]; // x_mm, y_mm, speed_cm_s
export type StoredTarget = [number, number, number, number | null, number | null];
export type StoredSample = [number, StoredTarget[]]; // [t_ms od początku paczki, Cele]

export interface Batch {
  fw: string;
  rssi: number | null;
  uptime: number | null;
  startMs: number;
  samples: [number, RawTarget[]][];
}

export const MAX_SAMPLES_PER_BATCH = 120;
export const PRESENCE_MIN_SAMPLES = 3; // 3 próbki co 0,5 s = ≥ 1 s
export const RECORDING_GAP_MS = 30_000;

const isInt = (v: unknown, lim = 100_000): v is number =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= lim;

export function parseBatch(body: unknown): { ok: true; batch: Batch } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "body" };
  const b = body as Record<string, unknown>;
  const startMs = typeof b.start === "string" ? Date.parse(b.start) : NaN;
  if (!Number.isFinite(startMs)) return { ok: false, error: "start" };
  if (!Array.isArray(b.s) || b.s.length === 0 || b.s.length > MAX_SAMPLES_PER_BATCH) {
    return { ok: false, error: "s" };
  }
  const samples: [number, RawTarget[]][] = [];
  for (const s of b.s) {
    if (!Array.isArray(s) || s.length !== 2 || !isInt(s[0], 600_000) || !Array.isArray(s[1]) || s[1].length > 3) {
      return { ok: false, error: "sample" };
    }
    const targets: RawTarget[] = [];
    for (const t of s[1]) {
      if (!Array.isArray(t) || t.length !== 3 || !t.every((v) => isInt(v, 32_767))) {
        return { ok: false, error: "target" };
      }
      targets.push([t[0], t[1], t[2]]);
    }
    samples.push([s[0], targets]);
  }
  return {
    ok: true,
    batch: {
      fw: typeof b.fw === "string" ? b.fw.slice(0, 32) : "?",
      rssi: isInt(b.rssi, 200) ? b.rssi : null,
      uptime: isInt(b.uptime, 1e9) ? b.uptime : null,
      startMs,
      samples,
    },
  };
}

export interface PlanContext {
  outline: Rect[];
  pose: Pose;
}

/** Przelicza Cele na Plan i odrzuca Duchy poza Maską. Bez Kalibracji zostawia surowe dane. */
export function processSamples(batch: Batch, plan: PlanContext | null) {
  let targetCount = 0;
  let maxTargets = 0;
  const samples: StoredSample[] = batch.samples.map(([t, targets]) => {
    const kept: StoredTarget[] = [];
    for (const [x, y, v] of targets) {
      if (!plan) {
        kept.push([x, y, v, null, null]);
        continue;
      }
      const [px, py] = toPlan(plan.pose, x, y);
      if (!inMask(plan.outline, px, py)) continue;
      kept.push([x, y, v, Math.round(px), Math.round(py)]);
    }
    targetCount += kept.length;
    maxTargets = Math.max(maxTargets, kept.length);
    return [t, kept];
  });
  return { samples, targetCount, maxTargets };
}

/** Warunek Alertu obecności: co najmniej 3 kolejne próbki (≥ 1 s) z Celem w Masce. */
export function hasPresence(samples: StoredSample[], minRun = PRESENCE_MIN_SAMPLES): boolean {
  let run = 0;
  for (const [, targets] of samples) {
    run = targets.length > 0 ? run + 1 : 0;
    if (run >= minRun) return true;
  }
  return false;
}

export function shouldExtendRecording(
  last: { plan_id: string | null; ended_at: string } | null,
  planId: string | null,
  batchStartMs: number,
): boolean {
  if (!last) return false;
  if (last.plan_id !== planId) return false;
  return batchStartMs - Date.parse(last.ended_at) <= RECORDING_GAP_MS;
}

/** Gdzie na Planie ostatnio był Cel (do pokazania miejsca w Alercie obecności). */
export function presencePosition(samples: StoredSample[]): { x: number; y: number } | null {
  for (let i = samples.length - 1; i >= 0; i--) {
    const t = samples[i][1].find((tg) => tg[3] !== null && tg[4] !== null);
    if (t) return { x: t[3] as number, y: t[4] as number };
  }
  return null;
}
