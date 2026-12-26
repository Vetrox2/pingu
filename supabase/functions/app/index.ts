// Edge Function dla aplikacji (nagłówek x-access-code). Lista endpointów: docs/plan.md, sekcja 3.
import { corsHeaders, errorResponse, hasSecret, json, routeParts } from "../_shared/http.ts";
import { currentLiveSession, db, must, rows, countCall } from "../_shared/db.ts";
import type { Layout } from "../_shared/geometry.ts";

const LIVE_TTL_MS = 60_000;
const RADAR_ONLINE_MS = 10 * 60_000;
const UUID = /^[0-9a-f-]{36}$/i;

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function body(req: Request): Promise<Record<string, unknown>> {
  const b = await req.json().catch(() => null);
  if (typeof b !== "object" || b === null) throw new HttpError(400, "oczekiwano JSON");
  return b as Record<string, unknown>;
}

function validLayout(v: unknown): v is Layout {
  if (typeof v !== "object" || v === null) return false;
  const l = v as Layout;
  const rectOk = (r: Record<string, unknown>) =>
    ["x", "y", "w", "h", "rot"].every((k) => typeof r[k] === "number" && Number.isFinite(r[k] as number));
  return Array.isArray(l.outline) && Array.isArray(l.furniture) &&
    l.outline.length <= 20 && l.furniture.length <= 100 &&
    l.outline.every((r) => rectOk(r as unknown as Record<string, unknown>)) &&
    l.furniture.every((r) => rectOk(r as unknown as Record<string, unknown>));
}

function randomTopic(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return "live-" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function session() {
  const settings = must(await db().from("settings").select("active_plan_id, away_mode, away_since").eq("id", 1).single());
  const radar = must(await db().from("radar_status").select("*").eq("id", 1).single()) as {
    last_seen_at: string | null;
    firmware: string | null;
    rssi_dbm: number | null;
    uptime_s: number | null;
  };
  const online = !!radar.last_seen_at && Date.now() - Date.parse(radar.last_seen_at) < RADAR_ONLINE_MS;
  const pendingAlert = rows(
    await db().from("alerts").select("id, kind, created_at, plan_id, plan_x_cm, plan_y_cm, recording_id")
      .is("answered_at", null).eq("kind", "presence")
      .order("created_at", { ascending: false }).limit(1),
  )[0] as Record<string, unknown> | undefined;
  if (pendingAlert?.recording_id) {
    const rec = must(
      await db().from("recordings").select("started_at").eq("id", pendingAlert.recording_id as number).maybeSingle(),
    ) as { started_at: string } | null;
    pendingAlert.recording_started_at = rec?.started_at ?? null;
  }
  return { ok: true, ...settings, radar: { ...radar, online }, pending_alert: pendingAlert ?? null };
}

async function liveStart() {
  const existing = await currentLiveSession();
  const until = new Date(Date.now() + LIVE_TTL_MS).toISOString();
  if (existing) {
    must(await db().from("live_sessions").update({ expires_at: until }).eq("topic", existing.topic));
    return { topic: existing.topic, until_ms: Date.parse(until) };
  }
  const topic = randomTopic();
  must(await db().from("live_sessions").insert({ topic, expires_at: until }));
  return { topic, until_ms: Date.parse(until) };
}

async function liveKeepalive(b: Record<string, unknown>) {
  if (typeof b.topic !== "string") throw new HttpError(400, "topic");
  const until = new Date(Date.now() + LIVE_TTL_MS).toISOString();
  const rows = must(
    await db().from("live_sessions").update({ expires_at: until })
      .eq("topic", b.topic).gt("expires_at", new Date().toISOString()).select("topic"),
  ) as unknown[];
  if (rows.length === 0) return liveStart(); // sesja wygasła: nowa nazwa kanału
  return { topic: b.topic, until_ms: Date.parse(until) };
}

async function getPlan(id: string) {
  const plan = must(await db().from("plans").select("*").eq("id", id).maybeSingle());
  if (!plan) throw new HttpError(404, "nie ma takiego Planu");
  const calibration = must(await db().from("calibrations").select("*").eq("plan_id", id).maybeSingle());
  return { ...plan, calibration };
}

async function saveCalibration(planId: string, b: Record<string, unknown>) {
  const nums = ["radar_x_cm", "radar_y_cm", "heading_deg", "tx_cm", "ty_cm", "theta_rad", "rms_error_cm"];
  for (const k of nums) {
    if (typeof b[k] !== "number" || !Number.isFinite(b[k] as number)) throw new HttpError(400, k);
  }
  if (typeof b.mirrored !== "boolean" || !Array.isArray(b.points)) throw new HttpError(400, "mirrored/points");
  const row = Object.fromEntries([...nums, "mirrored", "points"].map((k) => [k, b[k]]));
  return must(
    await db().from("calibrations").upsert({ plan_id: planId, ...row, created_at: new Date().toISOString() })
      .select().single(),
  );
}

async function patchSettings(b: Record<string, unknown>) {
  const update: Record<string, unknown> = {};
  if ("active_plan_id" in b) {
    if (b.active_plan_id !== null && (typeof b.active_plan_id !== "string" || !UUID.test(b.active_plan_id))) {
      throw new HttpError(400, "active_plan_id");
    }
    update.active_plan_id = b.active_plan_id;
  }
  if ("away_mode" in b) {
    if (typeof b.away_mode !== "boolean") throw new HttpError(400, "away_mode");
    update.away_mode = b.away_mode;
    update.away_since = b.away_mode ? new Date().toISOString() : null;
    update.last_presence_alert_at = null;
  }
  return must(await db().from("settings").update(update).eq("id", 1).select().single());
}

function range(url: URL) {
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!from || !to || !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to))) {
    throw new HttpError(400, "from/to");
  }
  return { from, to };
}

async function recordings(url: URL) {
  const { from, to } = range(url);
  let q = db().from("recordings").select("*").gte("started_at", from).lt("started_at", to)
    .order("started_at", { ascending: true }).limit(500);
  const planId = url.searchParams.get("plan_id");
  if (planId) q = q.eq("plan_id", planId);
  return must(await q);
}

async function recordingSamples(id: number) {
  const recording = must(await db().from("recordings").select("*").eq("id", id).maybeSingle());
  if (!recording) throw new HttpError(404, "nie ma takiego Nagrania");
  const batches = must(
    await db().from("motion_batches").select("started_at, samples").eq("recording_id", id)
      .order("started_at", { ascending: true }),
  ) as { started_at: string; samples: [number, (number | null)[][]][] }[];
  // spłaszczone próbki: [czas_ms, [[plan_x, plan_y, raw_x, raw_y], ...]]
  const samples = batches.flatMap((b) => {
    const start = Date.parse(b.started_at);
    return b.samples.map(([t, targets]) => [start + t, targets.map((tg) => [tg[3], tg[4], tg[0], tg[1]])]);
  });
  return { recording, samples };
}

async function heatmap(url: URL) {
  const { from, to } = range(url);
  const planId = url.searchParams.get("plan_id");
  const cell = Number(url.searchParams.get("cell") ?? 20);
  if (!planId || !UUID.test(planId)) throw new HttpError(400, "plan_id");
  if (!Number.isInteger(cell) || cell < 5 || cell > 100) throw new HttpError(400, "cell");
  const cells = must(await db().rpc("heatmap", { p_plan: planId, p_from: from, p_to: to, p_cell: cell }));
  const hours = must(await db().rpc("heatmap_hours", { p_plan: planId, p_from: from, p_to: to }));
  return { cell, cells, hours };
}

async function answerAlert(id: number, b: Record<string, unknown>) {
  if (b.answer !== "me" && b.answer !== "not_me") throw new HttpError(400, "answer");
  must(await db().from("alerts").update({ answer: b.answer, answered_at: new Date().toISOString() }).eq("id", id));
  if (b.answer === "me") await patchSettings({ away_mode: false });
  return { ok: true };
}

async function route(req: Request): Promise<unknown> {
  const url = new URL(req.url);
  const [a, b, c] = routeParts(req, "app");
  const m = req.method;

  if (m === "GET" && a === "session") return session();
  if (m === "POST" && a === "live" && b === "start") return liveStart();
  if (m === "POST" && a === "live" && b === "keepalive") return liveKeepalive(await body(req));

  if (a === "plans" && !b) {
    if (m === "GET") {
      const plans = rows(await db().from("plans").select("id, name, layout, updated_at").order("created_at")) as {
        id: string;
      }[];
      const cals = rows(await db().from("calibrations").select("plan_id, rms_error_cm, points, created_at")) as {
        plan_id: string;
        rms_error_cm: number;
        points: unknown[];
        created_at: string;
      }[];
      const byPlan = new Map(cals.map((c) => [c.plan_id, c]));
      return plans.map((p) => {
        const c = byPlan.get(p.id);
        return {
          ...p,
          calibration_summary: c
            ? { rms_error_cm: c.rms_error_cm, points: c.points.length, created_at: c.created_at }
            : null,
        };
      });
    }
    if (m === "POST") {
      const p = await body(req);
      if (typeof p.name !== "string" || !p.name.trim()) throw new HttpError(400, "name");
      const layout = p.layout ?? { outline: [], furniture: [] };
      if (!validLayout(layout)) throw new HttpError(400, "layout");
      return must(await db().from("plans").insert({ name: p.name.trim().slice(0, 80), layout }).select().single());
    }
  }
  if (a === "plans" && b) {
    if (!UUID.test(b)) throw new HttpError(400, "id");
    if (c === "calibration") {
      if (m === "PUT") return saveCalibration(b, await body(req));
      if (m === "DELETE") {
        must(await db().from("calibrations").delete().eq("plan_id", b));
        return { ok: true };
      }
    }
    if (!c && m === "GET") return getPlan(b);
    if (!c && m === "PUT") {
      const p = await body(req);
      const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (typeof p.name === "string" && p.name.trim()) update.name = p.name.trim().slice(0, 80);
      if ("layout" in p) {
        if (!validLayout(p.layout)) throw new HttpError(400, "layout");
        update.layout = p.layout;
      }
      return must(await db().from("plans").update(update).eq("id", b).select().single());
    }
    if (!c && m === "DELETE") {
      must(await db().from("plans").delete().eq("id", b));
      return { ok: true };
    }
  }

  if (m === "PATCH" && a === "settings") return patchSettings(await body(req));
  if (m === "GET" && a === "recordings" && !b) return recordings(url);
  if (m === "GET" && a === "recordings" && c === "samples") return recordingSamples(Number(b));
  if (m === "GET" && a === "heatmap") return heatmap(url);

  if (m === "POST" && a === "push-token") {
    const p = await body(req);
    if (typeof p.token !== "string" || p.token.length < 20) throw new HttpError(400, "token");
    must(await db().from("push_tokens").upsert({ token: p.token }));
    return { ok: true };
  }
  if (m === "GET" && a === "alerts") {
    let q = db().from("alerts").select("*").order("created_at", { ascending: false }).limit(100);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    if (from && Number.isFinite(Date.parse(from))) q = q.gte("created_at", from);
    if (to && Number.isFinite(Date.parse(to))) q = q.lt("created_at", to);
    return must(await q);
  }
  if (m === "POST" && a === "alerts" && c === "answer") return answerAlert(Number(b), await body(req));

  if (m === "GET" && a === "diagnostics") {
    const stats = must(await db().rpc("db_stats"));
    const radar = must(await db().from("radar_status").select("*").eq("id", 1).single());
    return { radar, stats, server_time_ms: Date.now() };
  }

  throw new HttpError(404, "nie ma takiej ścieżki");
}

Deno.serve(async (req) => {
  countCall("app");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!hasSecret(req, "x-access-code", "ACCESS_CODE")) return errorResponse(401, "zły Kod dostępu");
  try {
    return json(await route(req));
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e.status, e.message);
    console.error(e);
    return errorResponse(500, "błąd serwera");
  }
});
