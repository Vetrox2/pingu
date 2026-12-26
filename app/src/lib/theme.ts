// Motyw „Arktyka”: jasny, ciemny albo jak system. Wybór trzymany na urządzeniu.
import { useEffect, useState } from "react";

export type ThemeMode = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "pingu-theme";
const EVENT = "pingu-theme";
const mq = () => window.matchMedia("(prefers-color-scheme: dark)");

export const parseThemeMode = (v: string | null): ThemeMode => (v === "light" || v === "dark" ? v : "system");
export const resolveTheme = (mode: ThemeMode, systemDark: boolean): Theme =>
  mode === "system" ? (systemDark ? "dark" : "light") : mode;

export function getThemeMode(): ThemeMode {
  try {
    return parseThemeMode(localStorage.getItem(KEY));
  } catch {
    return "system";
  }
}

function apply() {
  const theme = resolveTheme(getThemeMode(), mq().matches);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0b1622" : "#eef6fb");
  window.dispatchEvent(new Event(EVENT));
}

export function setThemeMode(mode: ThemeMode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* tryb prywatny: motyw tylko do zamknięcia */
  }
  apply();
}

/** Wywołać raz przed renderem, żeby nie mignęło jasnym tłem. */
export function initTheme() {
  apply();
  mq().addEventListener("change", apply);
}

export function useTheme(): Theme {
  const read = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const [theme, setTheme] = useState<Theme>(read);
  useEffect(() => {
    const on = () => setTheme(read());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return theme;
}
