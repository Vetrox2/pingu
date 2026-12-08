import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

let client: SupabaseClient | null = null;

/** Klient z kluczem serwisowym (omija RLS). Używany tylko w Edge Functions. */
export function db(): SupabaseClient {
  if (!client) {
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) throw new Error("Brak SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

/** Rzuca błąd zapytania, żeby nie zgubić go po cichu. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

/** Jak must, ale dla list: brak danych = pusta lista. */
export function rows<T>(res: { data: T[] | null; error: { message: string } | null }): T[] {
  return must(res) ?? [];
}

export async function currentLiveSession() {
  const found = rows(
    await db().from("live_sessions").select("topic, expires_at")
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: false }).limit(1),
  );
  return found[0] ?? null;
}
