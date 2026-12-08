// Trwały zapis na urządzeniu: na Androidzie Capacitor Preferences, w przeglądarce localStorage.
import { Preferences } from "@capacitor/preferences";

const CODE_KEY = "pingu.accessCode";

export async function loadAccessCode(): Promise<string | null> {
  return (await Preferences.get({ key: CODE_KEY })).value;
}

export async function saveAccessCode(code: string): Promise<void> {
  await Preferences.set({ key: CODE_KEY, value: code });
}

export async function clearAccessCode(): Promise<void> {
  await Preferences.remove({ key: CODE_KEY });
}

export async function loadCached<T>(key: string): Promise<T | null> {
  const v = (await Preferences.get({ key: `pingu.cache.${key}` })).value;
  if (!v) return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

export async function saveCached(key: string, value: unknown): Promise<void> {
  await Preferences.set({ key: `pingu.cache.${key}`, value: JSON.stringify(value) });
}

export async function getFlag(key: string): Promise<boolean> {
  return (await Preferences.get({ key: `pingu.flag.${key}` })).value === "1";
}

export async function setFlag(key: string, on: boolean): Promise<void> {
  await Preferences.set({ key: `pingu.flag.${key}`, value: on ? "1" : "0" });
}
