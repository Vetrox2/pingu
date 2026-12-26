import { IonContent, IonPage, IonSpinner } from "@ionic/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { PlanCanvas, type CanvasMarker } from "../components/PlanCanvas";
import { Icon } from "../components/Ui";
import { api } from "../lib/api";
import { usePlan, usePlans, useSession } from "../lib/hooks";
import { hotspot, peakHours } from "../lib/insight";
import { positionsAt, timeSpan } from "../lib/playback";
import type { Alert, Recording } from "../lib/types";

const EMPTY_LAYOUT = { outline: [], furniture: [] };
const SPEEDS = [1, 4, 16];
const RANGES = [
  { key: "24h", label: "24 h", ms: 24 * 3600_000 },
  { key: "7d", label: "7 dni", ms: 7 * 24 * 3600_000 },
  { key: "30d", label: "30 dni", ms: 30 * 24 * 3600_000 },
];
const DAY_MS = 24 * 3600_000;
const WEEKDAYS = ["nd", "pn", "wt", "śr", "cz", "pt", "sb"];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const hm = (ms: number) => new Date(ms).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
const hms = (ms: number) => new Date(ms).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const duration = (r: Recording) => {
  const s = Math.max(1, Math.round((Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000));
  return s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`;
};

function Player({ recording, layout, alert, onBack }: {
  recording: Recording;
  layout: React.ComponentProps<typeof PlanCanvas>["layout"];
  alert: Alert | undefined;
  onBack: () => void;
}) {
  const data = useQuery({ queryKey: ["samples", recording.id], queryFn: () => api.recordingSamples(recording.id) });
  const samples = data.data?.samples ?? [];
  const [start, end] = timeSpan(samples);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const last = useRef<number | null>(null);

  useEffect(() => {
    setT(start);
    setPlaying(false);
  }, [recording.id, start]);

  useEffect(() => {
    if (!playing) {
      last.current = null;
      return;
    }
    let raf = 0;
    const tick = (now: number) => {
      if (last.current !== null) {
        const dt = (now - last.current) * speed;
        setT((prev) => {
          const next = prev + dt;
          if (next >= end) {
            setPlaying(false);
            return end;
          }
          return next;
        });
      }
      last.current = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, end]);

  const dots = useMemo(() => positionsAt(samples, t), [samples, t]);
  const hasPlanCoords = samples.some((s) => s[1].some((tg) => tg[0] !== null));
  const alertAt = alert ? Date.parse(alert.created_at) : null;
  const alertPct = alertAt && end > start ? Math.min(100, Math.max(0, ((alertAt - start) / (end - start)) * 100)) : null;
  const pct = end > start ? ((t - start) / (end - start)) * 100 : 0;
  const markers: CanvasMarker[] = alert?.plan_x_cm != null && alert.plan_y_cm != null
    ? [{ x: alert.plan_x_cm, y: alert.plan_y_cm, label: "alert", color: "#ea580c" }]
    : [];

  return (
    <>
      <header className="p-head" style={{ gap: 8 }}>
        <button className="p-icon-btn" aria-label="Lista nagrań" onClick={onBack}><Icon name="back" size={22} /></button>
        <div className="p-grow">
          <div className="p-over">{new Date(recording.started_at).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1 style={{ fontSize: 22 }}>{hm(Date.parse(recording.started_at))}–{hm(Date.parse(recording.ended_at))}</h1>
        </div>
        {alert && <span className="p-chip p-chip--warm">alert</span>}
      </header>

      <div className="p-plan p-plan--grow">
        {data.isLoading ? <div style={{ display: "grid", placeItems: "center", height: "100%" }}><IonSpinner /></div> : <PlanCanvas layout={layout} dots={dots} markers={markers} />}
      </div>
      {!data.isLoading && !hasPlanCoords && <p className="p-muted" style={{ margin: "0 4px" }}>To nagranie powstało bez kalibracji, więc nie ma pozycji na planie.</p>}

      <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ position: "relative", height: 28, display: "flex", alignItems: "center" }}>
          <div className="p-progress" style={{ width: "100%" }}><span style={{ width: `${pct}%` }} /></div>
          {alertPct !== null && (
            <span title="Alert obecności" style={{ position: "absolute", left: `calc(${alertPct}% - 6px)`, width: 12, height: 12, borderRadius: "50%", background: "#ea580c", border: "2px solid var(--p-surface)" }} />
          )}
          <input
            type="range"
            aria-label="Pozycja w nagraniu"
            min={start}
            max={Math.max(end, start + 1)}
            step={100}
            value={t}
            onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }}
            style={{ position: "absolute", inset: 0, width: "100%", opacity: 0, cursor: "pointer" }}
          />
        </div>
        <div className="p-row">
          <button
            className="p-btn"
            style={{ width: 56, height: 56, padding: 0, borderRadius: "50%" }}
            aria-label={playing ? "Pauza" : "Odtwórz"}
            onClick={() => { if (t >= end) setT(start); setPlaying(!playing); }}
          >
            <Icon name={playing ? "pause" : "play"} size={24} />
          </button>
          <div className="p-grow">
            <div style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{hms(t || start)}</div>
            <div className="p-muted" style={{ fontSize: 12 }}>do {hms(end)} · do {recording.max_targets} os.</div>
          </div>
          <div className="p-pills">
            {SPEEDS.map((s) => (
              <button key={s} style={{ padding: "0 12px" }} aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function Heatmap({ planId, layout }: { planId: string; layout: React.ComponentProps<typeof PlanCanvas>["layout"] }) {
  const [range, setRange] = useState(RANGES[1]);
  const heat = useQuery({
    queryKey: ["heatmap", planId, range.key],
    queryFn: () => api.heatmap(planId, new Date(Date.now() - range.ms), new Date()),
  });
  const spot = heat.data ? hotspot(layout, heat.data) : null;
  const hours = heat.data?.hours ? peakHours(heat.data.hours) : null;
  const empty = heat.data && heat.data.cells.length === 0;

  return (
    <>
      <div className="p-row">
        <div className="p-pills">
          {RANGES.map((r) => (
            <button key={r.key} aria-pressed={r.key === range.key} onClick={() => setRange(r)}>{r.label}</button>
          ))}
        </div>
        {heat.isFetching && <IonSpinner name="dots" />}
      </div>
      <div className="p-plan p-plan--grow">
        <PlanCanvas layout={layout} heat={heat.data ?? null} />
        <div style={{ position: "absolute", left: 12, bottom: 10, display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, color: "var(--p-muted)" }}>
          rzadko
          <span style={{ width: 64, height: 8, borderRadius: 4, background: "linear-gradient(90deg, #fde68a, #fb923c, #dc2626)" }} />
          często
        </div>
      </div>
      <section className="p-card p-row">
        <span className="p-badge-icon" style={{ width: 40, height: 40, borderRadius: 14, background: "var(--p-warm-bg)", color: "var(--p-warm)" }}><Icon name="star" size={20} /></span>
        <div className="p-grow">
          {empty ? (
            <><h3>Pusto w tym okresie</h3><div className="p-muted">Nikt się nie kręcił po pokoju.</div></>
          ) : spot ? (
            <><h3>Najczęściej: przy „{spot.label}”</h3><div className="p-muted">{Math.round(spot.share * 100)}% ruchu{hours ? ` · zwykle ${hours}` : ""}</div></>
          ) : (
            <><h3>Ruch rozłożony po pokoju</h3><div className="p-muted">{hours ? `Zwykle o ${hours}` : "Kratki 20 × 20 cm"}</div></>
          )}
        </div>
      </section>
    </>
  );
}

export default function HistoryPage() {
  const session = useSession();
  const plans = usePlans();
  const [planId, setPlanId] = useState<string | null>(null);
  const effectivePlanId = planId ?? session.data?.active_plan_id ?? plans.data?.[0]?.id ?? null;
  const plan = usePlan(effectivePlanId);
  const [mode, setMode] = useState<"recordings" | "heatmap">("recordings");
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [selected, setSelected] = useState<Recording | null>(null);

  const dayEnd = new Date(day.getTime() + DAY_MS);
  const recordings = useQuery({
    queryKey: ["recordings", effectivePlanId, day.getTime()],
    enabled: mode === "recordings" && !!effectivePlanId,
    queryFn: () => api.recordings(day, dayEnd, effectivePlanId ?? undefined),
  });
  const alerts = useQuery({
    queryKey: ["alerts", day.getTime()],
    enabled: mode === "recordings",
    queryFn: () => api.alerts(day, dayEnd),
  });
  const alertFor = (r: Recording) => alerts.data?.find((a) => a.kind === "presence" && a.recording_id === r.id);

  const layout = plan.data?.layout ?? EMPTY_LAYOUT;
  const today = startOfDay(new Date());
  const week = Array.from({ length: 7 }, (_, i) => new Date(today.getTime() - (6 - i) * DAY_MS));

  if (selected) {
    return (
      <IonPage>
        <IonContent>
          <div className="p-page">
            <Player recording={selected} layout={layout} alert={alertFor(selected)} onBack={() => setSelected(null)} />
          </div>
        </IonContent>
      </IonPage>
    );
  }

  return (
    <IonPage>
      <IonContent>
        <div className="p-page">
          <header className="p-head">
            <h1 className="p-title">Historia</h1>
            {(plans.data?.length ?? 0) > 1 && (
              <select
                aria-label="Plan"
                value={effectivePlanId ?? ""}
                onChange={(e) => { setPlanId(e.target.value); setSelected(null); }}
                style={{ height: 40, borderRadius: 14, border: 0, padding: "0 12px", background: "var(--p-surface)", color: "var(--p-ink)", font: "inherit", fontWeight: 700 }}
              >
                {plans.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </header>

          <div className="p-seg">
            <button aria-pressed={mode === "recordings"} onClick={() => setMode("recordings")}>Nagrania</button>
            <button aria-pressed={mode === "heatmap"} onClick={() => setMode("heatmap")}>Mapa cieplna</button>
          </div>

          {!effectivePlanId && plans.data && <div className="p-card"><h3>Brak planów</h3><div className="p-muted">Historia jest zapisywana dla aktywnego planu.</div></div>}

          {mode === "recordings" && effectivePlanId && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6 }}>
                {week.map((d) => {
                  const on = d.getTime() === day.getTime();
                  return (
                    <button
                      key={d.getTime()}
                      aria-pressed={on}
                      onClick={() => setDay(d)}
                      style={{ border: 0, borderRadius: 16, padding: "8px 0", font: "inherit", cursor: "pointer", background: on ? "var(--p-primary)" : "var(--p-surface)", color: on ? "var(--p-on-primary)" : "var(--p-ink)" }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 700, color: on ? "inherit" : "var(--p-muted)" }}>{WEEKDAYS[d.getDay()]}</div>
                      <div style={{ fontSize: 17, fontWeight: 800 }}>{d.getDate()}</div>
                    </button>
                  );
                })}
              </div>

              <section className="p-card" style={{ padding: "14px 16px" }}>
                <div style={{ position: "relative", height: 18, borderRadius: 9, background: "var(--p-bg)", overflow: "hidden" }}>
                  {recordings.data?.map((r) => {
                    const a = (Date.parse(r.started_at) - day.getTime()) / DAY_MS;
                    const b = (Date.parse(r.ended_at) - day.getTime()) / DAY_MS;
                    return (
                      <span
                        key={r.id}
                        style={{ position: "absolute", top: 0, bottom: 0, left: `${a * 100}%`, width: `max(4px, ${(b - a) * 100}%)`, borderRadius: 4, background: alertFor(r) ? "#ea580c" : "var(--p-sky)" }}
                      />
                    );
                  })}
                </div>
                <div className="p-row" style={{ justifyContent: "space-between", fontSize: 11, color: "var(--p-muted)", fontWeight: 700, marginTop: 4 }}>
                  <span>0</span><span>6</span><span>12</span><span>18</span><span>24</span>
                </div>
              </section>

              <div className="p-list">
                {recordings.isLoading && <IonSpinner />}
                {recordings.data?.length === 0 && (
                  <div className="p-card" style={{ textAlign: "center" }}>
                    <h3>Cisza tego dnia</h3>
                    <div className="p-muted">Radar niczego nie nagrał.</div>
                  </div>
                )}
                {recordings.data?.map((r) => {
                  const alert = alertFor(r);
                  return (
                    <button key={r.id} className="p-list-item" onClick={() => setSelected(r)} style={alert ? { boxShadow: "inset 4px 0 0 #ea580c" } : undefined}>
                      <span className="p-badge-icon" style={{ width: 40, height: 40, borderRadius: 14, background: alert ? "var(--p-warm-bg)" : "var(--p-primary-soft)", color: alert ? "var(--p-warm)" : "var(--p-primary)" }}>
                        <Icon name={alert ? "alert" : "play"} size={18} />
                      </span>
                      <div className="p-grow">
                        <div style={{ fontWeight: 800 }}>{hm(Date.parse(r.started_at))}–{hm(Date.parse(r.ended_at))}</div>
                        <div className="p-muted" style={{ fontSize: 13 }}>
                          {duration(r)} · {r.max_targets === 1 ? "1 osoba" : `do ${r.max_targets} osób`}
                          {alert ? ` · alert${alert.answer === "me" ? " (to Ty)" : alert.answer === "not_me" ? " (nie Ty)" : ""}` : ""}
                        </div>
                      </div>
                      <span style={{ display: "flex", transform: "rotate(180deg)", color: "var(--p-soft)" }}><Icon name="back" size={18} /></span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {mode === "heatmap" && effectivePlanId && <Heatmap planId={effectivePlanId} layout={layout} />}
        </div>
      </IonContent>
    </IonPage>
  );
}
