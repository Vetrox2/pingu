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
let readyHandler: ((u: PendingUpdate) => void) | null = null;

/** Co wyszło z ostatniego sprawdzenia: widać w Ustawieniach, bo telefonu nie podejrzymy bez kabla. */
export interface UpdateStatus {
  at: number;
  text: string;
  error?: boolean;
}
let status: UpdateStatus | null = null;
const listeners = new Set<(s: UpdateStatus) => void>();
function report(text: string, error = false) {
  status = { at: Date.now(), text, error };
  listeners.forEach((l) => l(status!));
  if (error) console.warn("aktualizacja:", text);
}
export const getUpdateStatus = () => status;
export function onUpdateStatus(fn: (s: UpdateStatus) => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function check(force = false) {
  if (busy || (!force && Date.now() - lastCheck < CHECK_EVERY_MS)) return;
  busy = true;
  lastCheck = Date.now();
  report("sprawdzam…");
  try {
    const res = await fetch(RELEASES_URL, { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return report(`GitHub odpowiedział ${res.status}`, true);
    const latest = pickWebBundle(await res.json());
    if (!latest) return report("brak paczki pingu-web w wydaniach", true);
    if (!isNewer(latest.version, APP_VERSION)) return report(`masz najnowszą (${APP_VERSION})`);
    report(`pobieram ${latest.version}…`);
    const bundle = await CapacitorUpdater.download({ url: latest.url, version: latest.version, checksum: latest.checksum });
    await CapacitorUpdater.next({ id: bundle.id }); // zadziała przy następnym schowaniu aplikacji
    report(`pobrano ${latest.version}, włączy się po ponownym otwarciu`);
    readyHandler?.({ id: bundle.id, version: latest.version });
  } catch (e) {
    report(`błąd: ${(e as Error)?.message ?? String(e)}`, true);
  } finally {
    busy = false;
  }
}

/** Ręczne sprawdzenie z Ustawień, bez czekania na odstęp. */
export function checkNow() {
  if (!Capacitor.isNativePlatform()) return report("aktualizacje w tle działają tylko w aplikacji na Androida");
  return check(true);
}

/** Wołać raz przy starcie. Potwierdza, że bieżąca paczka działa (inaczej wtyczka wróci do poprzedniej). */
export async function initUpdater(onReady: (u: PendingUpdate) => void) {
  if (!Capacitor.isNativePlatform()) return;
  readyHandler = onReady;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch (e) {
    report(`notifyAppReady: ${(e as Error)?.message ?? String(e)}`, true);
  }
  check(true);
  App.addListener("appStateChange", (s) => {
    if (s.isActive) check();
  });
}

/** Natychmiastowe przeładowanie na pobraną wersję. */
export function applyNow(u: PendingUpdate) {
  return CapacitorUpdater.set({ id: u.id });
}
