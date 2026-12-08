// Powiadomienia push przez Firebase Cloud Messaging (HTTP v1).
// Sekret FCM_SERVICE_ACCOUNT = cała zawartość pliku JSON konta serwisowego z Firebase.
import { importPKCS8, SignJWT } from "npm:jose@5";
import { db, must } from "./db.ts";

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

function serviceAccount(): ServiceAccount | null {
  const raw = Deno.env.get("FCM_SERVICE_ACCOUNT");
  if (!raw) return null;
  return JSON.parse(raw);
}

async function accessToken(sa: ServiceAccount): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const key = await importPKCS8(sa.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/firebase.messaging" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(sa.client_email)
    .setSubject(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!res.ok) throw new Error(`OAuth Google: ${res.status} ${await res.text()}`);
  const body = await res.json();
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return cachedToken.value;
}

/** Wysyła powiadomienie na wszystkie zarejestrowane urządzenia. Zwraca liczbę udanych wysyłek. */
export async function sendPush(title: string, body: string, data: Record<string, string>): Promise<number> {
  const sa = serviceAccount();
  if (!sa) {
    console.warn("FCM_SERVICE_ACCOUNT nie ustawiony, pomijam push");
    return 0;
  }
  const tokens = must(await db().from("push_tokens").select("token")) as { token: string }[];
  if (tokens.length === 0) return 0;
  const bearer = await accessToken(sa);
  let sent = 0;
  for (const { token } of tokens) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data,
          android: { priority: "HIGH", notification: { channel_id: "pingu-alerts" } },
        },
      }),
    });
    if (res.ok) {
      sent++;
    } else if (res.status === 404) {
      // UNREGISTERED: token wygasł albo aplikacja odinstalowana
      console.warn(`FCM odrzucił token (${res.status}), usuwam`);
      await db().from("push_tokens").delete().eq("token", token);
    } else {
      console.error(`FCM ${res.status}: ${await res.text()}`);
    }
  }
  return sent;
}
