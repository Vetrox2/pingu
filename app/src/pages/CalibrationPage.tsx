// Kreator Kalibracji: 1) Radar na Planie, 2) Punkty kontrolne, 3) wynik i zapis.
import { IonContent, IonPage, IonSpinner, useIonRouter, useIonToast, useIonViewDidEnter, useIonViewDidLeave } from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { fitPose, fitQuality, type Pose, toPlan, withAnchors } from "@shared/geometry.ts";
import { PlanCanvas, type CanvasMarker } from "../components/PlanCanvas";
import { Icon } from "../components/Ui";
import { api } from "../lib/api";
import { usePlan } from "../lib/hooks";
import { useLiveFrames, usePageVisible } from "../lib/live";
import type { CalibrationPoint, LiveFrame } from "../lib/types";

const COLLECT_MS = 3000;
const MIN_FRAMES = 5;

/** Odwrotność toPlan: punkt Planu (cm) -> przewidywana pozycja w układzie radaru (mm). */
function toRadar(pose: Pose, px: number, py: number) {
  const dx = px - pose.tx, dy = py - pose.ty;
  const c = Math.cos(pose.theta), s = Math.sin(pose.theta);
  const lx = c * dx + s * dy;
  const ly = -s * dx + c * dy;
  return { x: (pose.mirrored ? -lx : lx) * 10, y: -ly * 10 };
}

export default function CalibrationPage() {
  const { id } = useParams<{ id: string }>();
  const plan = usePlan(id);
  const qc = useQueryClient();
  const router = useIonRouter();
  const [toast] = useIonToast();

  const [step, setStep] = useState<"radar" | "points" | "result">("radar");
  const [radarPos, setRadarPos] = useState<{ x: number; y: number } | null>(null);
  const [heading, setHeading] = useState(0);
  const [points, setPoints] = useState<CalibrationPoint[]>([]);
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null);
  const [collectStart, setCollectStart] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const collected = useRef<LiveFrame[]>([]);

  // start od zapisanej Kalibracji, jeśli jest
  useEffect(() => {
    const c = plan.data?.calibration;
    if (c && !radarPos) {
      setRadarPos({ x: c.radar_x_cm, y: c.radar_y_cm });
      setHeading(Math.round(c.heading_deg / 5) * 5);
    }
  }, [plan.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const [onScreen, setOnScreen] = useState(true);
  useIonViewDidEnter(() => setOnScreen(true));
  useIonViewDidLeave(() => setOnScreen(false));
  const visible = usePageVisible();
  const { frame, status } = useLiveFrames(onScreen && visible && step !== "radar");

  const fit = useMemo(
    () => (radarPos ? fitPose(points, radarPos, heading) : null),
    [points, radarPos, heading],
  );
  // Kotwice: odczyt radaru w każdym Punkcie kontrolnym trafia tam, gdzie stuknięto, pomiędzy płynnie
  const corrected = useMemo(() => (fit ? withAnchors(fit.pose, points) : null), [fit, points]);


  // zbieranie ramek dla Punktu kontrolnego
  useEffect(() => {
    if (collectStart !== null && frame && frame.receivedAt >= collectStart) collected.current.push(frame);
  }, [frame, collectStart]);

  useEffect(() => {
    if (collectStart === null) return;
    const t = setInterval(() => {
      const p = Math.min(1, (Date.now() - collectStart) / COLLECT_MS);
      setProgress(p);
      if (p >= 1) {
        clearInterval(t);
        finishCollect();
      }
    }, 100);
    return () => clearInterval(t);
  }, [collectStart]); // eslint-disable-line react-hooks/exhaustive-deps

  const finishCollect = () => {
    setCollectStart(null);
    if (!pending || !fit) return;
    const predicted = toRadar(fit.pose, pending.x, pending.y);
    const chosen = collected.current
      .filter((f) => f.c.length > 0)
      .map((f) => f.c.reduce((best, t) =>
        Math.hypot(t[0] - predicted.x, t[1] - predicted.y) < Math.hypot(best[0] - predicted.x, best[1] - predicted.y) ? t : best));
    if (chosen.length < MIN_FRAMES) {
      toast({ message: "Radar cię nie widział. Stań w polu widzenia i kołysz się lub dreptaj w miejscu.", duration: 3500, color: "warning", position: "top" });
      return;
    }
    // mediana zamiast średniej: pojedyncze odczyty Ducha nie przesuwają punktu
    const median = (v: number[]) => {
      const a = v.slice().sort((p, q) => p - q);
      const m = a.length >> 1;
      return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    };
    const avg = { x: median(chosen.map((t) => t[0])), y: median(chosen.map((t) => t[1])) };
    setPoints([...points, { plan: pending, radar: avg }]);
    setPending(null);
  };

  const startCollect = () => {
    collected.current = [];
    setProgress(0);
    setCollectStart(Date.now());
  };

  const onTap = (p: { x: number; y: number }) => {
    const snapped = { x: Math.round(p.x), y: Math.round(p.y) };
    if (step === "radar") setRadarPos(snapped);
    if (step === "points" && collectStart === null) setPending(snapped);
  };

  const save = async () => {
    if (!fit || !radarPos) return;
    setSaving(true);
    try {
      await api.saveCalibration(id, {
        radar_x_cm: radarPos.x,
        radar_y_cm: radarPos.y,
        heading_deg: heading,
        tx_cm: fit.pose.tx,
        ty_cm: fit.pose.ty,
        theta_rad: fit.pose.theta,
        mirrored: fit.pose.mirrored,
        rms_error_cm: fit.rmsCm,
        points: points.map((p, i) => ({ ...p, residual_cm: fit.residualsCm[i] })),
      });
      // radar stoi w pokoju, który właśnie skalibrowano: ten plan staje się aktywny
      await api.updateSettings({ active_plan_id: id });
      qc.invalidateQueries({ queryKey: ["plan", id] });
      qc.invalidateQueries({ queryKey: ["plans"] });
      qc.invalidateQueries({ queryKey: ["session"] });
      toast({ message: "Kalibracja zapisana, plan jest teraz aktywny", duration: 2000, position: "top" });
      router.push("/live", "root");
    } catch (e) {
      toast({ message: `Nie zapisano: ${(e as Error).message}`, duration: 3000, color: "danger", position: "top" });
    } finally {
      setSaving(false);
    }
  };

  if (!plan.data) {
    return (
      <IonPage>
        <IonContent className="ion-padding ion-text-center">
          <IonSpinner />
        </IonContent>
      </IonPage>
    );
  }

  const markers: CanvasMarker[] = [
    ...points.map((p, i) => ({ ...p.plan, label: `P${i + 1}` })),
    ...(pending ? [{ ...pending, label: "tu stoję", color: "#0ea5e9" }] : []),
  ];
  // podgląd: gdzie radar widzi Cele przy obecnym dopasowaniu
  const dots = fit && frame && Date.now() - frame.receivedAt < 2000
    ? frame.c.map(([x, y]) => {
      const [px, py] = toPlan(corrected ?? fit.pose, x, y);
      return { x: px, y: py };
    })
    : [];

  const steps: { key: typeof step; label: string; enabled: boolean }[] = [
    { key: "radar", label: "1 · Radar", enabled: true },
    { key: "points", label: "2 · Punkty", enabled: !!radarPos },
    { key: "result", label: "3 · Wynik", enabled: !!radarPos && points.length > 0 },
  ];
  const order = ["radar", "points", "result"];
  const quality = fit ? fitQuality(fit.rmsCm) : null;
  const resultCard = quality === "dobra" ? "p-card--ok" : quality === "średnia" ? "" : "p-card--warm";

  return (
    <IonPage>
      <IonContent>
        <div className="p-page">
          <header className="p-head" style={{ gap: 8 }}>
            <button className="p-icon-btn" aria-label="Wstecz" onClick={() => router.push(`/plans/${id}`, "back")}><Icon name="back" size={22} /></button>
            <div className="p-grow">
              <div className="p-over">{plan.data.name}</div>
              <h1 style={{ fontSize: 22 }}>Kalibracja</h1>
            </div>
          </header>
          <ol className="p-steps">
            {steps.map((st) => (
              <li
                key={st.key}
                className={st.key === step ? "on" : order.indexOf(st.key) < order.indexOf(step) ? "done" : ""}
                style={{ cursor: st.enabled ? "pointer" : "default", opacity: st.enabled ? 1 : 0.5 }}
                onClick={() => st.enabled && setStep(st.key)}
              >
                {st.label}
              </li>
            ))}
          </ol>

          <div className="p-plan p-plan--grow" style={{ minHeight: 260 }}>
            <PlanCanvas
              layout={plan.data.layout}
              pose={step === "radar" ? null : corrected ?? null}
              radarMarker={step === "radar" && radarPos ? { ...radarPos, headingDeg: heading } : null}
              markers={markers}
              dots={dots}
              onTap={onTap}
            />
            {step !== "radar" && (
              <div style={{ position: "absolute", left: 14, top: 12 }}>
                {status === "listening"
                  ? <span className="p-chip"><span className="p-dot" />widzę cele: {frame?.c.length ?? 0}</span>
                  : <span className="p-chip p-chip--grey">łączenie z radarem…</span>}
              </div>
            )}
          </div>

          {step === "radar" && (
            <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <h3>Gdzie stoi radar?</h3>
                <div className="p-muted">Stuknij jego miejsce na planie i ustaw, w którą stronę patrzy.</div>
              </div>
              <div className="p-row">
                <button className="p-btn p-btn--xs p-btn--soft" aria-label="Obróć w lewo o 90°" onClick={() => setHeading((heading + 270) % 360)}>−90°</button>
                <input
                  type="range" min={0} max={355} step={5} value={heading}
                  aria-label="Kierunek radaru"
                  onChange={(e) => setHeading(Number(e.target.value))}
                  style={{ flex: 1, accentColor: "var(--p-primary)" }}
                />
                <button className="p-btn p-btn--xs p-btn--soft" aria-label="Obróć w prawo o 90°" onClick={() => setHeading((heading + 90) % 360)}>+90°</button>
                <strong style={{ width: 44, textAlign: "right" }}>{heading}°</strong>
              </div>
              <button className="p-btn p-btn--block" disabled={!radarPos} onClick={() => setStep("points")}>{radarPos ? "Dalej: punkty" : "Najpierw stuknij miejsce radaru"}</button>
            </section>
          )}

          {step === "points" && (
            <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <h3>{collectStart !== null ? "Dreptaj w miejscu…" : pending ? `Punkt ${points.length + 1}: stań tam i zbieraj` : `Punkt ${points.length + 1}: stuknij na planie, gdzie stoisz`}</h3>
                <div className="p-muted">
                  Radar gubi osobę nieruchomą, więc przez 3 s dreptaj w miejscu. Zrób 2–3 punkty daleko od siebie.
                </div>
              </div>
              {collectStart !== null && <div className="p-progress"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
              <div className="p-grid2">
                <button className="p-btn" disabled={!pending || collectStart !== null || status !== "listening"} onClick={startCollect}>{collectStart !== null ? "Zbieram…" : "Zbieraj punkt (3 s)"}</button>
                <button className="p-btn p-btn--soft" disabled={points.length === 0 || collectStart !== null} onClick={() => setStep("result")}>Zobacz wynik</button>
              </div>
              {points.length > 0 && (
                <div className="p-list">
                  {points.map((p, i) => (
                    <div key={i} className="p-list-item" style={{ background: "var(--p-bg)" }}>
                      <span className="p-badge-icon" style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--p-ok-bg)", color: "var(--p-ok-ink)", fontWeight: 800, fontSize: 13 }}>P{i + 1}</span>
                      <div className="p-grow">
                        <div style={{ fontWeight: 700 }}>({p.plan.x}, {p.plan.y}) cm na planie</div>
                        <div className="p-muted" style={{ fontSize: 12 }}>
                          {fit?.residualsCm[i] !== undefined ? `odchyłka ${fit.residualsCm[i].toFixed(0)} cm` : "zapisany"}
                        </div>
                      </div>
                      <button className="p-icon-btn" style={{ background: "var(--p-danger-bg)", color: "var(--p-danger-btn)", width: 36, height: 36 }} aria-label={`Usuń punkt ${i + 1}`} onClick={() => setPoints(points.filter((_, j) => j !== i))}><Icon name="trash" size={18} /></button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {step === "result" && fit && (
            <section className={`p-card ${resultCard}`} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="p-row">
                <Icon name="radar" size={30} width={2} />
                <div className="p-grow">
                  <div style={{ fontSize: 20, fontWeight: 800 }}>Radar zgodny {quality === "dobra" ? "dobrze" : quality === "średnia" ? "średnio" : "słabo"} · {fit.rmsCm.toFixed(0)} cm</div>
                  <div style={{ fontSize: 13, opacity: 0.85 }}>
                    kąt {((fit.pose.theta * 180) / Math.PI).toFixed(0)}°{fit.pose.mirrored ? " · oś X odwrócona" : ""} · {points.length} pkt
                  </div>
                </div>
              </div>
              <div style={{ fontSize: 14, lineHeight: 1.45, opacity: 0.9 }}>
                Średnio o tyle radar mierzy obok stukniętych miejsc. Po zapisie odczyty w Punktach kontrolnych są ściągane
                dokładnie na nie, a pomiędzy poprawka przechodzi płynnie. {quality === "zła" ? "Przy tak dużej różnicy dodaj punkty tam, gdzie kropka najbardziej ucieka." : "Przejdź się po pokoju: kropka powinna iść za Tobą."}
              </div>
              <div className="p-grid2">
                <button className="p-btn" onClick={save} disabled={saving}>Zapisz kalibrację</button>
                <button className="p-btn p-btn--soft" onClick={() => setStep("points")}>Dodaj punkty</button>
              </div>
            </section>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
