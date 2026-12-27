// Płynny ruch kropek między ramkami Podglądu na żywo (ramki przychodzą co ~0,2 s).
import { useEffect, useRef, useState } from "react";

type P = { x: number; y: number };
const JUMP_CM = 150; // dalej niż to = inny Cel albo zamiana slotów: przeskok zamiast przejazdu przez pokój

/** Jeden krok animacji: każda kropka zbliża się do najbliższego Celu z wykładniczym opóźnieniem tauMs. */
export function tweenStep(shown: P[], targets: P[], dtMs: number, tauMs: number): P[] {
  const k = 1 - Math.exp(-dtMs / tauMs);
  const free = shown.slice();
  return targets.map((t) => {
    let best = -1, bestD = Infinity;
    free.forEach((s, i) => {
      const d = Math.hypot(s.x - t.x, s.y - t.y);
      if (d < bestD) { best = i; bestD = d; }
    });
    if (best < 0 || bestD > JUMP_CM) return { x: t.x, y: t.y };
    const s = free.splice(best, 1)[0];
    return { x: s.x + (t.x - s.x) * k, y: s.y + (t.y - s.y) * k };
  });
}

/** Kropki wygładzone w czasie: animacja co klatkę ekranu, tylko gdy coś się jeszcze rusza. */
export function useTweenedDots(targets: P[], tauMs = 140): P[] {
  const [shown, setShown] = useState<P[]>(targets);
  const current = useRef<P[]>(targets);
  const target = useRef(targets);
  target.current = targets;
  const key = targets.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(";");

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      const goal = target.current;
      const next = tweenStep(current.current, goal, dt, tauMs);
      current.current = next;
      setShown(next);
      const moving = next.some((p, i) => Math.hypot(p.x - goal[i].x, p.y - goal[i].y) > 0.5);
      if (moving) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, tauMs]);

  return shown;
}
