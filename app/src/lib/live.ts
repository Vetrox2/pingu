// Podgląd na żywo: otwiera Sesję podglądu, słucha kanału Realtime i podtrzymuje sesję co 30 s.
import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, configMissing } from "./config";
import type { LiveFrame } from "./types";

const KEEPALIVE_MS = 30_000;

// Klient tylko do Realtime: dane i tak są zamknięte przez RLS (ADR 0002).
export const realtime = configMissing
  ? null
  : createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });

export type LiveStatus = "off" | "starting" | "listening" | "error";

export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState === "visible");
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);
  return visible;
}

export function useLiveFrames(enabled: boolean) {
  const [frame, setFrame] = useState<LiveFrame | null>(null);
  const [status, setStatus] = useState<LiveStatus>("off");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const topicRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !realtime) {
      setStatus("off");
      return;
    }
    let cancelled = false;
    let channel: RealtimeChannel | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;

    const subscribe = (topic: string) => {
      if (channel) realtime.removeChannel(channel);
      topicRef.current = topic;
      channel = realtime
        .channel(topic)
        .on("broadcast", { event: "frame" }, ({ payload }) => {
          const now = Date.now();
          const f = payload as { t: number; c: [number, number, number][] };
          setFrame({ t: f.t, c: f.c ?? [], receivedAt: now });
          setLatencyMs(now - f.t);
        })
        .subscribe((s) => {
          if (s === "SUBSCRIBED") setStatus("listening");
          if (s === "CHANNEL_ERROR" || s === "TIMED_OUT") setStatus("error");
        });
    };

    setStatus("starting");
    api.liveStart()
      .then((r) => {
        if (cancelled) return;
        subscribe(r.topic);
        timer = setInterval(async () => {
          try {
            const k = await api.liveKeepalive(topicRef.current ?? r.topic);
            if (k.topic !== topicRef.current) subscribe(k.topic);
          } catch {
            setStatus("error");
          }
        }, KEEPALIVE_MS);
      })
      .catch(() => !cancelled && setStatus("error"));

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      if (channel) realtime.removeChannel(channel);
      setStatus("off");
    };
  }, [enabled]);

  return { frame, status, latencyMs };
}

/** Ślad ostatnich kilku sekund dla każdej kropki (dopasowanie po odległości). */
export class TrailKeeper {
  private trails: { pts: { x: number; y: number; at: number }[] }[] = [];

  constructor(private keepMs = 5000, private matchCm = 80) {}

  update(points: { x: number; y: number }[], now = Date.now()) {
    const used = new Set<number>();
    for (const p of points) {
      let best = -1, bestD = this.matchCm;
      this.trails.forEach((tr, i) => {
        const last = tr.pts[tr.pts.length - 1];
        const d = last ? Math.hypot(last.x - p.x, last.y - p.y) : Infinity;
        if (!used.has(i) && d < bestD) {
          best = i;
          bestD = d;
        }
      });
      if (best < 0) {
        this.trails.push({ pts: [] });
        best = this.trails.length - 1;
      }
      used.add(best);
      this.trails[best].pts.push({ ...p, at: now });
    }
    for (const tr of this.trails) tr.pts = tr.pts.filter((q) => now - q.at <= this.keepMs);
    this.trails = this.trails.filter((tr) => tr.pts.length > 0);
    return this.trails.map((tr) => tr.pts.map((q) => ({ x: q.x, y: q.y })));
  }
}
