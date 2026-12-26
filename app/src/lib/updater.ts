// Aktualizacje interfejsu w tle (Android): przy starcie i po powrocie do aplikacji sprawdza GitHub Releases,
// pobiera nowszą paczkę `pingu-web-X.Y.Z.zip` i podmienia ją przy następnym schowaniu aplikacji.
// Zmiany natywne (nowe wtyczki, uprawnienia) dalej wymagają nowego APK.
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { CapacitorUpdater } from "@capgo/capacitor-updater";
import { APP_VERSION } from "./config";
import { isNewer, pickWebBundle } from "./version";

const RELEASES_URL = "https://api.github.com/repos/Vetrox2/pingu/releases?per_page=10";
const CHECK_EVERY_MS = 2 * 60_000; // przy starcie zawsze, po powrocie do aplikacji najwyżej co 2 min

export interface PendingUpdate {
  id: string;
  version: string;
}

let lastCheck = 0;
let busy = false;

async function check(onReady: (u: PendingUpdate) => void) {
  if (busy || Date.now() - lastCheck < CHECK_EVERY_MS) return;
  busy = true;
  lastCheck = Date.now();
  try {
    const res = await fetch(RELEASES_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return;
    const latest = pickWebBundle(await res.json());
    if (!latest || !isNewer(latest.version, APP_VERSION)) return;
    const bundle = await CapacitorUpdater.download({ url: latest.url, version: latest.version });
    await CapacitorUpdater.next({ id: bundle.id }); // zadziała przy następnym schowaniu aplikacji
    onReady({ id: bundle.id, version: latest.version });
  } catch (e) {
    console.warn("aktualizacja:", e);
  } finally {
    busy = false;
  }
}

/** Wołać raz przy starcie. Potwierdza, że bieżąca paczka działa (inaczej wtyczka wróci do poprzedniej). */
export async function initUpdater(onReady: (u: PendingUpdate) => void) {
  if (!Capacitor.isNativePlatform()) return;
  await CapacitorUpdater.notifyAppReady();
  check(onReady);
  App.addListener("appStateChange", (s) => {
    if (s.isActive) check(onReady);
  });
}

/** Natychmiastowe przeładowanie na pobraną wersję. */
export function applyNow(u: PendingUpdate) {
  return CapacitorUpdater.set({ id: u.id });
}
