import { poseFromCalibration, type Correspondence } from "../_shared/geometry.ts";
// Edge Function dla Radaru (nagłówek x-radar-code).
//   POST /device/batch      paczka próbek Historii ruchu (co 2,5 s, gdy Radar coś wykrywa)
//   POST /device/heartbeat  Sygnał życia (co 5 min)
// Odpowiedź zawsze zawiera aktualną Sesję podglądu, żeby ESP wiedział, czy nadawać na żywo.
import { corsHeaders, errorResponse, hasSecret, json, routeParts } from "../_shared/http.ts";
import { currentLiveSession, db, must, rows, countCall } from "../_shared/db.ts";
import {
  hasPresence,
  parseBatch,
  type PlanContext,
  presencePosition,
  processSamples,
  shouldExtendRecording,
} from "../_shared/ingest.ts";
import type { Layout } from "../_shared/geometry.ts";
import { sendPush } from "../_shared/fcm.ts";

const PRESENCE_COOLDOWN_MS = 5 * 60_000;

async function touchStatus(fw: string, rssi: number | null, uptime: number | null) {
  must(await db().from("radar_status").update({
    last_seen_at: new Date().toISOString(),
    firmware: fw,
    rssi_dbm: rssi,
    uptime_s: uptime,
  }).eq("id", 1));
  // Radar znowu działa: kolejna awaria ma dać nowe powiadomienie.
  must(await db().from("settings").update({ last_offline_alert_at: null }).eq("id", 1).not("last_offline_alert_at", "is", null));
}

async function liveReply() {
  const live = await currentLiveSession();
  return json({
    server_time_ms: Date.now(),
    live: live ? { topic: live.topic, until_ms: Date.parse(live.expires_at) } : null,
  });
}

async function loadActivePlan(activePlanId: string | null): Promise<PlanContext | null> {
  if (!activePlanId) return null;
  const plan = must(await db().from("plans").select("layout").eq("id", activePlanId).maybeSingle()) as
    | { layout: Layout }
    | null;
  const cal = must(
    await db().from("calibrations").select("tx_cm, ty_cm, theta_rad, mirrored, points").eq("plan_id", activePlanId).maybeSingle(),
  ) as { tx_cm: number; ty_cm: number; theta_rad: number; mirrored: boolean; points: Correspondence[] | null } | null;
  if (!plan || !cal) return null; // bez Kalibracji: surowe dane, bez Maski
  return {
    outline: plan.layout.outline ?? [],
    pose: poseFromCalibration(cal), // sztywna poza + Kotwice z Punktów kontrolnych
  };
}

async function handleBatch(req: Request): Promise<Response> {
  const parsed = parseBatch(await req.json().catch(() => null));
  if (!parsed.ok) return errorResponse(400, `zła paczka: ${parsed.error}`);
  const batch = parsed.batch;
  await touchStatus(batch.fw, batch.rssi, batch.uptime);

  const settings = must(
    await db().from("settings").select("active_plan_id, away_mode, last_presence_alert_at").eq("id", 1).single(),
  ) as { active_plan_id: string | null; away_mode: boolean; last_presence_alert_at: string | null };

  const planCtx = await loadActivePlan(settings.active_plan_id);
  const { samples, targetCount, maxTargets } = processSamples(batch, planCtx);

  let recordingId: number | null = null;
  if (targetCount > 0) {
    const lastT = samples[samples.length - 1][0];
    const endIso = new Date(batch.startMs + lastT).toISOString();
    const last = rows(
      await db().from("recordings").select("id, plan_id, ended_at, max_targets")
        .order("ended_at", { ascending: false }).limit(1),
    )[0] as { id: number; plan_id: string | null; ended_at: string; max_targets: number } | undefined;

    if (last && shouldExtendRecording(last, settings.active_plan_id, batch.startMs)) {
      recordingId = last.id;
      must(await db().from("recordings").update({
        ended_at: endIso,
        max_targets: Math.max(last.max_targets, maxTargets),
      }).eq("id", last.id));
    } else {
      const created = must(await db().from("recordings").insert({
        plan_id: settings.active_plan_id,
        started_at: new Date(batch.startMs).toISOString(),
        ended_at: endIso,
        max_targets: maxTargets,
      }).select("id").single()) as { id: number };
      recordingId = created.id;
    }

    must(await db().from("motion_batches").insert({
      recording_id: recordingId,
      plan_id: settings.active_plan_id,
      started_at: new Date(batch.startMs).toISOString(),
      samples,
    }));
  }

  const cooledDown = !settings.last_presence_alert_at ||
    Date.now() - Date.parse(settings.last_presence_alert_at) >= PRESENCE_COOLDOWN_MS;
  if (settings.away_mode && cooledDown && hasPresence(samples)) {
    const pos = presencePosition(samples);
    const alert = must(
      await db().from("alerts").insert({
        kind: "presence",
        plan_id: settings.active_plan_id,
        plan_x_cm: pos?.x ?? null,
        plan_y_cm: pos?.y ?? null,
        recording_id: recordingId,
      }).select("id").single(),
    ) as { id: number };
    must(await db().from("settings").update({ last_presence_alert_at: new Date().toISOString() }).eq("id", 1));
    await sendPush(
      "Ktoś jest w pokoju",
      "Pingu wykrył ruch w Trybie poza domem. Stuknij, jeśli to Ty.",
      { kind: "presence", alert_id: String(alert.id) },
    ).catch((e) => console.error("push:", e));
  }

  return liveReply();
}

async function handleHeartbeat(req: Request): Promise<Response> {
  const b = await req.json().catch(() => ({})) as Record<string, unknown>;
  await touchStatus(
    typeof b.fw === "string" ? b.fw.slice(0, 32) : "?",
    typeof b.rssi === "number" ? b.rssi : null,
    typeof b.uptime === "number" ? b.uptime : null,
  );
  return liveReply();
}

Deno.serve(async (req) => {
  countCall("device");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!hasSecret(req, "x-radar-code", "RADAR_CODE")) return errorResponse(401, "zły Kod radaru");
  const [route] = routeParts(req, "device");
  try {
    if (req.method === "POST" && route === "batch") return await handleBatch(req);
    if (req.method === "POST" && route === "heartbeat") return await handleHeartbeat(req);
    return errorResponse(404, "nie ma takiej ścieżki");
  } catch (e) {
    console.error(e);
    return errorResponse(500, "błąd serwera");
  }
});
