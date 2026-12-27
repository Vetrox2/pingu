// Porównywanie wersji i wybór paczki aktualizacji z listy GitHub Releases.

const parts = (v: string) => v.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);

/** Czy wersja a jest nowsza niż b (semver bez dopisków). */
export function isNewer(a: string, b: string): boolean {
  const pa = parts(a), pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

interface GhRelease {
  tag_name: string;
  draft: boolean;
  assets: { name: string; browser_download_url: string; digest?: string | null }[];
}

const WEB_BUNDLE = /^pingu-web-(\d+\.\d+\.\d+)\.zip$/;

/**
 * Najnowsza (pierwsza na liście GitHuba) opublikowana paczka interfejsu `pingu-web-X.Y.Z.zip`
 * razem z jej SHA-256, które GitHub liczy sam (`digest`). Wtyczka aktualizacji bez sumy nie pobiera.
 */
export function pickWebBundle(releases: unknown[]): { version: string; url: string; checksum: string } | null {
  for (const r of releases as GhRelease[]) {
    if (r.draft) continue;
    for (const a of r.assets ?? []) {
      const m = WEB_BUNDLE.exec(a.name);
      const sha = /^sha256:([0-9a-f]+)$/i.exec(a.digest ?? "");
      if (m && sha) return { version: m[1], url: a.browser_download_url, checksum: sha[1].toLowerCase() };
    }
  }
  return null;
}
