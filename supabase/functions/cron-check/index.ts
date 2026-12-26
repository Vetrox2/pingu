// Wywoływana przez pg_cron co 5 min (supabase/sql/cron-check.sql).
// Brak Sygnału życia przez 10 min (2 brakujące) = jedno powiadomienie „Radar padł”.
import { corsHeaders, errorResponse, hasSecret, json } from "../_shared/http.ts";
import { db, must, countCall } from "../_shared/db.ts";
import { sendPush } from "../_shared/fcm.ts";

const OFFLINE_AFTER_MS = 10 * 60_000;

Deno.serve(async (req) => {
  countCall("cron-check");
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!hasSecret(req, "x-cron-secret", "CRON_SECRET")) return errorResponse(401, "zły sekret");
  try {
    const radar = must(await db().from("radar_status").select("last_seen_at").eq("id", 1).single()) as {
      last_seen_at: string | null;
    };
    const settings = must(await db().from("settings").select("last_offline_alert_at").eq("id", 1).single()) as {
      last_offline_alert_at: string | null;
    };
    if (!radar.last_seen_at) return json({ status: "radar jeszcze się nie zgłosił" });

    const silentMs = Date.now() - Date.parse(radar.last_seen_at);
    if (silentMs < OFFLINE_AFTER_MS) return json({ status: "ok", silent_s: Math.round(silentMs / 1000) });
    if (settings.last_offline_alert_at) return json({ status: "już powiadomiono" });

    const alert = must(await db().from("alerts").insert({ kind: "radar_offline" }).select("id").single()) as {
      id: number;
    };
    must(await db().from("settings").update({ last_offline_alert_at: new Date().toISOString() }).eq("id", 1));
    const minutes = Math.round(silentMs / 60_000);
    await sendPush("Radar padł", `Brak sygnału od ${minutes} min. Sprawdź zasilanie i Wi-Fi.`, {
      kind: "radar_offline",
      alert_id: String(alert.id),
    });
    return json({ status: "powiadomiono" });
  } catch (e) {
    console.error(e);
    return errorResponse(500, "błąd serwera");
  }
});
