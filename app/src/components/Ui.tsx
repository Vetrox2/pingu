// Drobne elementy wyglądu „Arktyka”: maskotka, ikony, przełącznik, krokomierz, miniatura Planu.
import type { ReactNode } from "react";
import type { Layout } from "@shared/geometry.ts";
import { rectBounds } from "@shared/geometry.ts";

type Mood = "happy" | "calm" | "alarm" | "sleep";

export function Mascot({ size = 52, mood = "calm", bg = "#38bdf8" }: { size?: number; mood?: Mood; bg?: string }) {
  const eyes =
    mood === "sleep" ? (
      <path d="M20 24 h4 M28 24 h4" stroke="#0f2a3d" strokeWidth="2" strokeLinecap="round" />
    ) : mood === "happy" ? (
      <path d="M19.5 25 q2.5 -3.5 5 0 M27.5 25 q2.5 -3.5 5 0" stroke="#0f2a3d" strokeWidth="2" fill="none" strokeLinecap="round" />
    ) : (
      <>
        <circle cx="22" cy="24" r="2" fill="#0f2a3d" />
        <circle cx="30" cy="24" r="2" fill="#0f2a3d" />
      </>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 52 52" aria-hidden="true" style={{ flex: "none" }}>
      <circle cx="26" cy="26" r="26" fill={bg} />
      <ellipse cx="26" cy="30" rx="13" ry="16" fill="#0f2a3d" />
      <ellipse cx="26" cy="33" rx="9" ry="11" fill="#ffffff" />
      {eyes}
      {mood === "alarm" ? (
        <ellipse cx="26" cy="29" rx="3" ry="2.4" fill="#f59e0b" />
      ) : (
        <path d="M23 28 Q26 26 29 28 Q26 31 23 28 Z" fill="#f59e0b" />
      )}
    </svg>
  );
}

const paths: Record<string, ReactNode> = {
  back: <path d="M15 18l-6-6 6-6" />,
  down: <path d="M6 9l6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  home: <path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  bell: <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0" />,
  alert: <><circle cx="12" cy="12" r="10" /><path d="M12 8v5M12 17h.01" /></>,
  power: <path d="M12 2v10M18.4 6.6a9 9 0 1 1-12.8 0" />,
  wifiOff: <path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M3 3l18 18" />,
  rotate: <><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>,
  trash: <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />,
  undo: <><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  redo: <><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  play: <path d="M8 5v14l11-7z" fill="currentColor" stroke="none" />,
  pause: <><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" stroke="none" /></>,
  radar: <><circle cx="12" cy="12" r="2" /><path d="M16 8a6 6 0 0 1 0 8M8 16a6 6 0 0 1 0-8" /></>,
  download: <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
  save: <path d="M5 4h11l3 3v13H5zM8 4v5h7M8 20v-6h8v6" />,
};

export function Icon({ name, size = 20, width = 2.2 }: { name: keyof typeof paths | string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="p-switch"
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function Stepper({ label, value, step = 5, min = 0, onChange }: { label: string; value: number; step?: number; min?: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.max(min, Math.round(v / step) * step));
  return (
    <div className="p-stepper">
      <button type="button" aria-label={`${label} mniej`} onClick={() => set(value - step)}>−</button>
      <label>
        <div className="p-k">{label}</div>
        <input
          type="number"
          inputMode="numeric"
          value={Math.round(value)}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onChange(Math.max(min, v));
          }}
        />
      </label>
      <button type="button" aria-label={`${label} więcej`} onClick={() => set(value + step)}>+</button>
    </div>
  );
}

/** Wymiary Obrysu w cm (np. do „320 × 410 cm”). */
export function outlineSize(layout: Layout): { w: number; h: number } | null {
  if (!layout.outline.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of layout.outline) {
    const b = rectBounds(r);
    minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
  }
  return { w: Math.round(maxX - minX), h: Math.round(maxY - minY) };
}

/** Statyczna miniatura Planu (lista Planów, dialog Alertu). */
export function MiniPlan({ layout, size = 88, marker, height }: { layout: Layout; size?: number; marker?: { x: number; y: number } | null; height?: number }) {
  const items = [...layout.outline, ...layout.furniture];
  const h = height ?? size;
  if (!items.length) return <div style={{ width: size, height: h, borderRadius: 16, background: "var(--p-plan-bg)", flex: "none" }} />;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of items) {
    const b = rectBounds(r);
    minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
  }
  const pad = Math.max(maxX - minX, maxY - minY) * 0.08;
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + 2 * pad} ${maxY - minY + 2 * pad}`;
  const sw = (maxX - minX) / 40;
  return (
    <svg width={size} height={h} viewBox={vb} preserveAspectRatio="xMidYMid meet" aria-hidden="true" style={{ flex: "none", borderRadius: 16, background: "var(--p-plan-bg)" }}>
      {layout.outline.map((r, i) => (
        <rect key={`o${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={sw * 2} transform={`rotate(${r.rot} ${r.x} ${r.y})`} style={{ fill: "var(--p-plan-bg)", stroke: "var(--p-wall)" }} strokeWidth={sw} />
      ))}
      {layout.furniture.map((r, i) => (
        <rect key={`f${i}`} x={r.x} y={r.y} width={r.w} height={r.h} rx={sw * 2} transform={`rotate(${r.rot} ${r.x} ${r.y})`} style={{ fill: "var(--p-furn)" }} />
      ))}
      {marker && (
        <>
          <circle cx={marker.x} cy={marker.y} r={sw * 6} fill="#ea580c" opacity={0.15} />
          <circle cx={marker.x} cy={marker.y} r={sw * 2.6} fill="#ea580c" style={{ stroke: "var(--p-surface)" }} strokeWidth={sw * 1.2} />
        </>
      )}
    </svg>
  );
}
