export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-access-code, x-radar-code, x-cron-secret",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export const errorResponse = (status: number, error: string) => json({ error }, status);

/** Porównanie w czasie stałym, żeby czas odpowiedzi nie zdradzał kodu. */
export function safeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

/** Sprawdza nagłówek z sekretem. Brak sekretu w konfiguracji = zawsze odmowa. */
export function hasSecret(req: Request, header: string, envName: string): boolean {
  const expected = Deno.env.get(envName);
  const given = req.headers.get(header);
  if (!expected || !given) return false;
  return safeEqual(given, expected);
}

/** Ścieżka po nazwie funkcji: /functions/v1/app/plans/1 -> ["plans", "1"]. */
export function routeParts(req: Request, functionName: string): string[] {
  const parts = new URL(req.url).pathname.split("/").filter(Boolean);
  const i = parts.indexOf(functionName);
  return i >= 0 ? parts.slice(i + 1) : parts;
}
