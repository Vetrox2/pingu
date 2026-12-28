import { IonContent, IonPage, useIonRouter, useIonViewDidEnter, useIonViewDidLeave } from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { inMask, poseFromCalibration, poseFromHeading, toPlan, type Pose } from "@shared/geometry.ts";
import { PlanCanvas } from "../components/PlanCanvas";
import { Icon, Mascot, Switch } from "../components/Ui";
import { api } from "../lib/api";
import { formatAgo, useOnline, usePlan, useSession } from "../lib/hooks";
import { TrailKeeper, useLiveFrames, usePageVisible } from "../lib/live";
import { useTweenedDots } from "../lib/tween";

const RAW_POSE: Pose = poseFromHeading(0, 0, 0);
const RAW_BOUNDS = { minX: -520, minY: -620, maxX: 520, maxY: 30 };
const EMPTY_LAYOUT = { outline: [], furniture: [] };

export function peopleHeadline(n: number): string {
  if (n === 0) return "Nikogo nie ma";
  if (n === 1) return "W pokoju jest 1 osoba";
  if (n < 5) return `W pokoju są ${n} osoby`;
  return `W pokoju jest ${n} osób`;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });

export default function LivePage() {
  const qc = useQueryClient();
  const router = useIonRouter();
  const session = useSession();
  const plan = usePlan(session.data?.active_plan_id);
  const online = useOnline();
  const visible = usePageVisible();
  const [onScreen, setOnScreen] = useState(true);
  useIonViewDidEnter(() => setOnScreen(true));
  useIonViewDidLeave(() => setOnScreen(false));

  const { frame, status, latencyMs } = useLiveFrames(onScreen && visible && online);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const cal = plan.data?.calibration ?? null;
  const [forceRaw, setForceRaw] = useState(false);
  const pose: Pose | null = cal && !forceRaw ? poseFromCalibration(cal) : null;
  const rawMode = !pose;

  const trails = useRef(new TrailKeeper());
  const { dots, trailLines } = useMemo(() => {
    if (!frame || now - frame.receivedAt > 3000) return { dots: [], trailLines: trails.current.update([]) };
    const p = pose ?? RAW_POSE;
    const outline = plan.data?.layout.outline ?? [];
    const pts = frame.c
      .map(([x, y]) => {
        const [px, py] = toPlan(p, x, y);
        return { x: px, y: py };
      })
      .filter((q) => rawMode || inMask(outline, q.x, q.y));
    return { dots: pts, trailLines: trails.current.update(pts) };
  }, [frame, now, forceRaw]); // eslint-disable-line react-hooks/exhaustive-deps

  const smoothDots = useTweenedDots(dots);
  const s = session.data;
  const radarOnline = !!s?.radar.online;
  const live = status === "listening" && radarOnline;
  const silentMin = s?.radar.last_seen_at ? Math.round((now - Date.parse(s.radar.last_seen_at)) / 60000) : null;

  const setAway = async (on: boolean) => {
    await api.updateSettings({ away_mode: on });
    qc.invalidateQueries({ queryKey: ["session"] });
  };
  const answer = async (a: "me" | "not_me") => {
    if (!s?.pending_alert) return;
    await api.answerAlert(s.pending_alert.id, a);
    qc.invalidateQueries({ queryKey: ["session"] });
  };

  const headline = !s ? "Łączę…" : !radarOnline ? "Radar nie odpowiada" : peopleHeadline(dots.length);
  const mood = s?.pending_alert ? "alarm" : !radarOnline ? "sleep" : dots.length ? "calm" : "happy";

  return (
    <IonPage>
      <IonContent>
        <div className="p-page">
          {!online && (
            <div className="p-banner"><Icon name="wifiOff" size={18} />Brak internetu: pokazuję ostatni zapisany plan</div>
          )}
          <header className="p-head">
            <Mascot mood={mood} bg={radarOnline ? "#38bdf8" : "#cbd9e6"} />
            <div className="p-grow">
              <div className="p-over">{plan.data?.name ?? (s?.active_plan_id ? "…" : "Widok radaru")}{forceRaw ? " · widok surowy" : ""}</div>
              <h1>{headline}</h1>
            </div>
            <button className="p-btn p-btn--xs p-btn--soft" style={{ background: "var(--p-surface)" }} onClick={() => router.push("/plans")}>Zmień plan</button>
          </header>

          {s?.pending_alert && (
            <section className="p-card p-card--warm" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="p-row">
                <span className="p-badge-icon" style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--p-warm-icon-bg)", color: "var(--p-warm-sub)" }}><Icon name="alert" size={18} /></span>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: "var(--p-warm-ink)" }}>Ktoś wszedł, a Ciebie nie ma</div>
                  <div style={{ fontSize: 13, color: "var(--p-warm-sub)" }}>{formatAgo(s.pending_alert.created_at)} · Tryb poza domem</div>
                </div>
              </div>
              <div className="p-grid2">
                <button className="p-btn p-btn--sm p-btn--warm" onClick={() => answer("me")}>To ja</button>
                <button className="p-btn p-btn--sm" style={{ background: "var(--p-surface)", color: "var(--p-warm-sub)" }} onClick={() => answer("not_me")}>To nie ja</button>
              </div>
            </section>
          )}

          {s && !radarOnline && (
            <section className="p-card p-card--danger p-row">
              <span className="p-badge-icon" style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--p-danger-icon-bg)", color: "var(--p-danger-sub)" }}><Icon name="power" size={18} /></span>
              <div>
                <div style={{ fontWeight: 800, fontSize: 15 }}>{silentMin === null ? "Radar jeszcze się nie zgłosił" : `Brak sygnału od ${silentMin} min`}</div>
                <div style={{ fontSize: 13, color: "var(--p-danger-sub)" }}>Sprawdź zasilanie i Wi-Fi radaru</div>
              </div>
            </section>
          )}

          {s && !s.active_plan_id && (
            <section className="p-card p-row">
              <div className="p-grow"><h3>Nie wybrano planu</h3><div className="p-muted">Widzisz surowy obraz radaru: radar na dole, patrzy w górę</div></div>
              <button className="p-btn p-btn--sm" onClick={() => router.push("/plans")}>Wybierz plan</button>
            </section>
          )}
          {s?.active_plan_id && plan.data && rawMode && !cal && (
            <section className="p-card p-row">
              <div className="p-grow"><h3>Ten plan nie ma kalibracji</h3><div className="p-muted">Widzisz surowy obraz radaru, bez ścian i bez odcinania duchów</div></div>
              <button className="p-btn p-btn--sm" onClick={() => router.push(`/plans/${plan.data!.id}/calibrate`)}>Kalibruj</button>
            </section>
          )}

          <div className="p-plan p-plan--grow">
            <PlanCanvas
              layout={rawMode ? EMPTY_LAYOUT : plan.data?.layout ?? EMPTY_LAYOUT}
              pose={pose ?? RAW_POSE}
              dots={smoothDots}
              trails={trailLines}
              extraBounds={rawMode ? RAW_BOUNDS : undefined}
            />
            {cal && (
              <button
                className="p-btn p-btn--xs p-btn--outline"
                style={{ position: "absolute", right: 10, top: 8 }}
                aria-pressed={forceRaw}
                onClick={() => setForceRaw(!forceRaw)}
              >
                <Icon name={forceRaw ? "back" : "radar"} size={15} />
                {forceRaw ? "Wróć do planu" : "Widok surowy"}
              </button>
            )}
            <div style={{ position: "absolute", left: 14, top: 12 }}>
              {live ? (
                <span className="p-chip"><span className="p-dot" />na żywo{latencyMs !== null ? ` · ${latencyMs} ms` : ""}</span>
              ) : (
                <span className="p-chip p-chip--grey">{status === "starting" ? "łączenie…" : status === "error" ? "błąd podglądu" : "podgląd wstrzymany"}</span>
              )}
            </div>
          </div>

          <div className="p-grid2">
            <div className="p-tile">
              <div className="p-k">Radar</div>
              <div className="p-v p-row" style={{ gap: 6 }}><span className="p-dot" style={{ background: radarOnline ? "#16a34a" : "#dc2626" }} />{radarOnline ? "działa" : "nie odpowiada"}</div>
              <div className="p-muted" style={{ fontSize: 12 }}>sygnał {formatAgo(s?.radar.last_seen_at ?? null)}</div>
            </div>
            <button
              className="p-tile p-tile--link"
              disabled={!plan.data}
              onClick={() => plan.data && router.push(`/plans/${plan.data.id}/calibrate`)}
            >
              <div className="p-k">Kalibracja</div>
              <div className="p-v">{cal ? `${cal.points.length} punktów` : "brak"}</div>
              <div className="p-go">{cal ? "Kalibruj ponownie ›" : "Skalibruj ›"}</div>
            </button>
          </div>

          <section className={`p-card p-row ${s?.away_mode ? "p-card--dark" : ""}`}>
            <Icon name="home" size={26} width={2} />
            <div className="p-grow">
              <div style={{ fontWeight: 800, fontSize: 16 }}>Nie ma mnie w domu</div>
              <div style={{ fontSize: 13, color: s?.away_mode ? "var(--p-dark-card-sub)" : "var(--p-muted)" }}>
                {s?.away_mode ? `Od ${s.away_since ? timeOf(s.away_since) : "teraz"}. Pingu zapinguje, gdy ktoś wejdzie` : "Włącz, a Pingu zapinguje, gdy ktoś wejdzie"}
              </div>
            </div>
            <Switch checked={!!s?.away_mode} disabled={!s} label="Tryb poza domem" onChange={setAway} />
          </section>
        </div>
      </IonContent>
    </IonPage>
  );
}
