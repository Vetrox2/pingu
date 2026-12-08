import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "./api";
import { loadCached, saveCached } from "./storage";
import type { Plan } from "./types";

export function useSession() {
  return useQuery({ queryKey: ["session"], queryFn: api.session, refetchInterval: 30_000 });
}

/** Plan z serwera; bez sieci ostatnia zapisana kopia (Plany działają offline do podglądu). */
export function usePlan(id: string | null | undefined) {
  return useQuery({
    queryKey: ["plan", id],
    enabled: !!id,
    queryFn: async () => {
      try {
        const plan = await api.plan(id!);
        await saveCached(`plan.${id}`, plan);
        return plan;
      } catch (e) {
        const cached = await loadCached<Plan>(`plan.${id}`);
        if (cached) return cached;
        throw e;
      }
    },
  });
}

export function usePlans() {
  return useQuery({
    queryKey: ["plans"],
    queryFn: async () => {
      try {
        const plans = await api.plans();
        await saveCached("plans", plans);
        return plans;
      } catch (e) {
        const cached = await loadCached<Plan[]>("plans");
        if (cached) return cached;
        throw e;
      }
    },
  });
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function useElementSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const r = entry.contentRect;
      setSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

export function formatAgo(iso: string | null): string {
  if (!iso) return "nigdy";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return `${s} s temu`;
  if (s < 3600) return `${Math.round(s / 60)} min temu`;
  if (s < 86400) return `${Math.round(s / 3600)} h temu`;
  return new Date(iso).toLocaleString("pl-PL");
}
