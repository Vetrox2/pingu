// Klient REST do Edge Function `app`. Każde żądanie niesie Kod dostępu (docs/adr/0002).
import type { Layout } from "@shared/geometry.ts";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";
import type { Alert, Calibration, PlaybackSample, Plan, Recording, Session } from "./types";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

let accessCode: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAccessCode(code: string | null) {
  accessCode = code;
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

async function call<T>(method: string, path: string, body?: unknown, code = accessCode): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/app/${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        "x-access-code": code ?? "",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Brak połączenia z serwerem");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && code === accessCode) onUnauthorized?.();
    throw new ApiError(res.status, data.error ?? `HTTP ${res.status}`);
  }
  return data as T;
}

const q = (params: Record<string, string | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined) as [string, string][]).toString();

export const api = {
  /** Sprawdza podany kod (bez zapisywania go). */
  checkCode: (code: string) => call<Session>("GET", "session", undefined, code),
  session: () => call<Session>("GET", "session"),

  liveStart: () => call<{ topic: string; until_ms: number }>("POST", "live/start"),
  liveKeepalive: (topic: string) => call<{ topic: string; until_ms: number }>("POST", "live/keepalive", { topic }),

  plans: () => call<Plan[]>("GET", "plans"),
  plan: (id: string) => call<Plan>("GET", `plans/${id}`),
  createPlan: (name: string, layout?: Layout) => call<Plan>("POST", "plans", { name, layout }),
  updatePlan: (id: string, patch: { name?: string; layout?: Layout }) => call<Plan>("PUT", `plans/${id}`, patch),
  deletePlan: (id: string) => call<{ ok: true }>("DELETE", `plans/${id}`),
  saveCalibration: (id: string, c: Omit<Calibration, "plan_id" | "created_at">) =>
    call<Calibration>("PUT", `plans/${id}/calibration`, c),

  updateSettings: (patch: { active_plan_id?: string | null; away_mode?: boolean }) =>
    call<unknown>("PATCH", "settings", patch),

  recordings: (from: Date, to: Date, planId?: string) =>
    call<Recording[]>("GET", `recordings?${q({ from: from.toISOString(), to: to.toISOString(), plan_id: planId })}`),
  recordingSamples: (id: number) =>
    call<{ recording: Recording; samples: PlaybackSample[] }>("GET", `recordings/${id}/samples`),
  heatmap: (planId: string, from: Date, to: Date, cell = 20) =>
    call<{ cell: number; cells: { cx: number; cy: number; n: number }[]; hours: { h: number; n: number }[] }>(
      "GET",
      `heatmap?${q({ plan_id: planId, from: from.toISOString(), to: to.toISOString(), cell: String(cell) })}`,
    ),

  pushToken: (token: string) => call<{ ok: true }>("POST", "push-token", { token }),
  alerts: (from?: Date, to?: Date) =>
    call<Alert[]>("GET", `alerts?${q({ from: from?.toISOString(), to: to?.toISOString() })}`),
  answerAlert: (id: number, answer: "me" | "not_me") => call<{ ok: true }>("POST", `alerts/${id}/answer`, { answer }),
  diagnostics: () =>
    call<{
      radar: Session["radar"];
      stats: {
        db_bytes: number; history_bytes: number; recordings: number; batches: number;
        calls_month?: number; calls_today?: number; calls_by_fn?: Record<string, number>;
      };
      server_time_ms: number;
    }>("GET", "diagnostics"),
};
