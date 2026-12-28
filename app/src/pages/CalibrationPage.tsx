// Kreator Kalibracji: 1) Radar na Planie, 2) Punkty kontrolne wg pinezek, 3) sprawdzenie na żywo i zapis.
import { IonContent, IonPage, IonSpinner, useIonRouter, useIonToast, useIonViewDidEnter, useIonViewDidLeave } from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { fitPose, type Pose, toPlan, withAnchors } from "@shared/geometry.ts";
import { PlanCanvas, type CanvasMarker } from "../components/PlanCanvas";
import { Icon } from "../components/Ui";
import { api } from "../lib/api";
import { usePlan } from "../lib/hooks";
import { describeSpot, looErrorCm, suggestSpots } from "../lib/calibrationSpots";
import { useLiveFrames, usePageVisible } from "../lib/live";
import { useTweenedDots } from "../lib/tween";
import type { CalibrationPoint, LiveFrame } from "../lib/types";

const COLLECT_MS = 3000;
const MIN_FRAMES = 5;
const SPOTS = 5; // tyle pinezek proponujemy
const MIN_POINTS = 3; // od tylu można sprawdzać i zapisać

type Spot = { x: number; y: number; point?: CalibrationPoint; skipped?: boolean };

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

  const [step, setStep] = useState<"radar" | "points" | "check">("radar");
  const [radarPos, setRadarPos] = useState<{ x: number; y: number } | null>(null);
  const [heading, setHeading] = useState(0);
  const [spots, setSpots] = useState<Spot[]>([]);
  const [justSaved, setJustSaved] = useState<number | null>(null); // numer świeżo zebranego punktu: pokazuje arkusz „co dalej”
  const [collectStart, setCollectStart] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const collected = useRef<LiveFrame[]>([]);

  // start od zapisanej Kalibracji, jeśli jest (miejsce i kierunek radaru)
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

  const points = useMemo(() => spots.filter((s) => s.point).map((s) => s.point!), [spots]);
  const fit = useMemo(() => (radarPos ? fitPose(points, radarPos, heading) : null), [points, radarPos, heading]);
  // Kotwice: odczyt radaru w każdym Punkcie kontrolnym trafia tam, gdzie stuknięto, pomiędzy płynnie
  const corrected = useMemo(() => (fit ? withAnchors(fit.pose, points) : null), [fit, points]);
  const accuracy = useMemo(() => (fit ? looErrorCm(fit.pose, points) : null), [fit, points]);

  const currentIdx = spots.findIndex((s) => !s.point && !s.skipped);
  const current = currentIdx >= 0 ? spots[currentIdx] : null;
  const done = points.length;

  const startPoints = () => {
    // pinezki rozstawiamy od nowa tylko, gdy nic jeszcze nie zebrano
    if (radarPos && plan.data && spots.every((s) => !s.point)) {
      setSpots(suggestSpots(plan.data.layout, radarPos, heading, SPOTS).map((p) => ({ ...p })));
    }
    setJustSaved(null);
    setStep("points");
  };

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
    if (!current || !fit) return;
    const predicted = toRadar(fit.pose, current.x, current.y);
    const chosen = collected.current
      .filter((f) => f.c.length > 0)
      .map((f) => f.c.reduce((best, t) =>
        Math.hypot(t[0] - predicted.x, t[1] - predicted.y) < Math.hypot(best[0] - predicted.x, best[1] - predicted.y) ? t : best));
    if (chosen.length < MIN_FRAMES) {
      toast({ message: "Radar Cię nie widział. Stań na pinezce i dreptaj w miejscu, potem spróbuj jeszcze raz.", duration: 3500, color: "warning", position: "top" });
      return;
    }
    // mediana zamiast średniej: pojedyncze odczyty Ducha nie przesuwają punktu
    const median = (v: number[]) => {
      const a = v.slice().sort((p, q) => p - q);
      const m = a.length >> 1;
      return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
    };
    const radar = { x: median(chosen.map((t) => t[0])), y: median(chosen.map((t) => t[1])) };
    const point = { plan: { x: current.x, y: current.y }, radar };
    setSpots(spots.map((s, i) => (i === currentIdx ? { ...s, point } : s)));
    setJustSaved(done + 1);
  };

  const startCollect = () => {
    collected.current = [];
    setProgress(0);
    setJustSaved(null);
    setCollectStart(Date.now());
  };

  const skipCurrent = () => setSpots(spots.map((s, i) => (i === currentIdx ? { ...s, skipped: true } : s)));
  const addSpot = () => {
    // nowa pinezka tam, gdzie kropka najbardziej ucieka: ustawiasz ją stuknięciem
    setSpots([...spots, { x: radarPos ? radarPos.x : 0, y: radarPos ? radarPos.y - 150 : 0 }]);
    setJustSaved(null);
    setStep("points");
  };
  const removePoint = (idx: number) => setSpots(spots.map((s, i) => (i === idx ? { x: s.x, y: s.y } : s)));

  const onTap = (p: { x: number; y: number }) => {
    const snapped = { x: Math.round(p.x), y: Math.round(p.y) };
    if (step === "radar") setRadarPos(snapped);
    // w kroku 2 stuknięcie przesuwa świecącą pinezkę (np. gdy w tym miejscu stoi mebel)
    if (step === "points" && collectStart === null && currentIdx >= 0) {
      setSpots(spots.map((s, i) => (i === currentIdx ? { ...s, ...snapped } : s)));
      setJustSaved(null);
    }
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

  // podgląd: gdzie radar widzi Cele przy obecnym dopasowaniu (z Kotwicami), płynnie
  const rawDots = fit && frame && Date.now() - frame.receivedAt < 2000
    ? frame.c.map(([x, y]) => {
      const [px, py] = toPlan(corrected ?? fit.pose, x, y);
      return { x: px, y: py };
    })
    : [];
  const dots = useTweenedDots(rawDots);

  if (!plan.data) {
    return (
      <IonPage>
        <IonContent className="ion-padding ion-text-center">
          <IonSpinner />
        </IonContent>
      </IonPage>
    );
  }

  const layout = plan.data.layout;
  const markers: CanvasMarker[] = step === "radar" ? [] : spots.map((s, i) => ({
    x: s.x,
    y: s.y,
    label: s.point ? `✓${i + 1}` : s.skipped ? `${i + 1} pominięty` : i === currentIdx && step === "points" ? `${i + 1} · tutaj` : `${i + 1}`,
    color: s.point ? "#16a34a" : s.skipped ? "#9fb7cc" : i === currentIdx && step === "points" ? "#1d4ed8" : "#9fb7cc",
  })).filter((_, i) => step === "points" || spots[i].point);

  const steps: { key: typeof step; label: string; enabled: boolean }[] = [
    { key: "radar", label: "1 · Radar", enabled: collectStart === null },
    { key: "points", label: "2 · Punkty", enabled: !!radarPos && collectStart === null },
    { key: "check", label: "3 · Sprawdzenie", enabled: done >= MIN_POINTS && collectStart === null },
  ];
  const order = ["radar", "points", "check"];
  const goStep = (k: typeof step) => (k === "points" ? startPoints() : setStep(k));
  const accText = accuracy === null ? null : accuracy < 15 ? "dobra" : accuracy < 35 ? "w porządku" : "słaba";

  return (
    <IonPage>
      <IonContent>
        <div className="p-page" style={{ paddingBottom: justSaved ? 230 : undefined }}>
          <header className="p-head" style={{ gap: 8 }}>
            <button className="p-icon-btn" aria-label="Wstecz" onClick={() => router.push(`/plans/${id}`, "back")}><Icon name="back" size={22} /></button>
            <div className="p-grow">
              <div className="p-over">{plan.data.name}</div>
              <h1 style={{ fontSize: 22 }}>Kalibracja</h1>
            </div>
            {step !== "radar" && (status === "listening"
              ? <span className="p-chip"><span className="p-dot" />widzę: {frame?.c.length ?? 0}</span>
              : <span className="p-chip p-chip--grey">łączenie…</span>)}
          </header>
          <ol className="p-steps">
            {steps.map((st) => (
              <li
                key={st.key}
                className={st.key === step ? "on" : order.indexOf(st.key) < order.indexOf(step) ? "done" : ""}
                style={{ cursor: st.enabled ? "pointer" : "default", opacity: st.enabled ? 1 : 0.5 }}
                onClick={() => st.enabled && goStep(st.key)}
              >
                {st.label}
              </li>
            ))}
          </ol>

          {step === "points" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", gap: 5 }}>
                {spots.map((s, i) => (
                  <span key={i} style={{ flex: 1, height: 8, borderRadius: 4, background: s.point ? "#16a34a" : s.skipped ? "var(--p-line)" : i === currentIdx ? "var(--p-primary)" : "var(--p-seg-bg)" }} />
                ))}
              </div>
              <div className="p-row" style={{ justifyContent: "space-between", fontSize: 12, fontWeight: 700, color: "var(--p-muted)" }}>
                <span>Punkty: {done} z {spots.length}</span>
                <span>wystarczy {MIN_POINTS}, lepiej {Math.max(SPOTS, spots.length)}</span>
              </div>
            </div>
          )}
          {step === "check" && (
            <p style={{ margin: "0 4px", fontSize: 15, lineHeight: 1.45 }}>
              <strong>Przejdź się po pokoju.</strong> Niebieska kropka powinna iść za Tobą. Zielone to Twoje punkty.
            </p>
          )}

          <div className="p-plan p-plan--grow" style={{ minHeight: 260 }}>
            <PlanCanvas
              layout={layout}
              pose={step === "radar" ? null : corrected ?? null}
              radarMarker={step === "radar" && radarPos ? { ...radarPos, headingDeg: heading } : null}
              markers={markers}
              dots={step === "radar" ? [] : dots}
              onTap={onTap}
            />
          </div>

          {step === "radar" && (
            <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <h3>Gdzie stoi radar?</h3>
                <div className="p-muted">Stuknij jego miejsce na planie i ustaw, w którą stronę patrzą anteny.</div>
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
              <button className="p-btn p-btn--block" disabled={!radarPos} onClick={startPoints}>{radarPos ? "Dalej: punkty" : "Najpierw stuknij miejsce radaru"}</button>
            </section>
          )}

          {step === "points" && current && !justSaved && (
            <>
              <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="p-row" style={{ gap: 12 }}>
                  <span style={{ width: 40, height: 40, flex: "none", borderRadius: "50%", background: "var(--p-primary)", color: "var(--p-on-primary)", display: "grid", placeItems: "center", fontWeight: 800, fontSize: 18 }}>{currentIdx + 1}</span>
                  <div className="p-grow">
                    <div style={{ fontWeight: 800, fontSize: 16 }}>{collectStart !== null ? "Dreptaj w miejscu…" : `Stań na punkcie ${currentIdx + 1}`}</div>
                    <div className="p-muted">
                      {collectStart !== null
                        ? "Radar gubi osobę, która stoi bez ruchu, więc lekko przestępuj z nogi na nogę."
                        : `${describeSpot(current, layout, radarPos ?? current)}. Stuknij plan, żeby przesunąć pinezkę.`}
                    </div>
                  </div>
                </div>
                {collectStart !== null && <div className="p-progress"><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>}
              </section>
              <button className="p-btn p-btn--block" disabled={collectStart !== null || status !== "listening"} onClick={startCollect}>
                {collectStart !== null ? `Zbieram… ${Math.ceil((1 - progress) * 3)} s` : status !== "listening" ? "Czekam na radar…" : "Stoję tu · zbieraj 3 s"}
              </button>
              {collectStart === null && (
                <div className="p-row" style={{ justifyContent: "center", gap: 14, fontSize: 13, fontWeight: 700 }}>
                  <button className="p-btn p-btn--xs p-btn--outline" onClick={skipCurrent}>Pomiń ten punkt</button>
                  {done >= MIN_POINTS && <button className="p-btn p-btn--xs p-btn--outline" onClick={() => setStep("check")}>Wystarczy, sprawdzam</button>}
                </div>
              )}
            </>
          )}

          {step === "points" && !current && !justSaved && (
            <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <h3>{done >= MIN_POINTS ? "Wszystkie punkty za Tobą" : `Masz ${done} z ${MIN_POINTS} potrzebnych punktów`}</h3>
              <div className="p-muted">{done >= MIN_POINTS ? "Sprawdź, czy kropka idzie za Tobą." : "Dodaj punkt i stuknij na planie, gdzie stoisz."}</div>
              <div className="p-grid2">
                <button className="p-btn p-btn--outline" onClick={addSpot}>Dodaj punkt</button>
                <button className="p-btn" disabled={done < MIN_POINTS} onClick={() => setStep("check")}>Sprawdź</button>
              </div>
            </section>
          )}

          {step === "check" && (
            <>
              <section className={`p-card p-row ${accText === "dobra" ? "p-card--ok" : accText === "słaba" ? "p-card--warm" : ""}`} style={{ gap: 12 }}>
                <Icon name="radar" size={28} width={2} />
                <div className="p-grow">
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{accuracy === null ? "Za mało punktów" : `Dokładność około ${Math.round(accuracy)} cm`}</div>
                  <div style={{ fontSize: 13, opacity: 0.85 }}>
                    {accuracy === null ? `Potrzebne co najmniej ${MIN_POINTS}.` : `Sprawdziłem: każdy punkt przewidziany z pozostałych ${done - 1}. ${accText === "słaba" ? "Dodaj punkt tam, gdzie kropka ucieka." : ""}`}
                  </div>
                </div>
              </section>
              <div style={{ textAlign: "center", fontWeight: 800 }}>Kropka idzie za Tobą?</div>
              <div className="p-grid2">
                <button className="p-btn p-btn--outline" onClick={addSpot}>Ucieka · dodaj punkt</button>
                <button className="p-btn" style={{ background: "#16a34a" }} onClick={save} disabled={saving || done < MIN_POINTS}>Tak, zapisz</button>
              </div>
              <div className="p-list">
                {spots.map((s, i) => s.point && (
                  <div key={i} className="p-list-item" style={{ cursor: "default" }}>
                    <span className="p-badge-icon" style={{ width: 32, height: 32, borderRadius: "50%", background: "var(--p-ok-bg)", color: "var(--p-ok-ink)", fontWeight: 800, fontSize: 13 }}>{i + 1}</span>
                    <div className="p-grow">
                      <div style={{ fontWeight: 700 }}>{describeSpot(s, layout, radarPos ?? s)}</div>
                      <div className="p-muted" style={{ fontSize: 12 }}>radar widział Cię {Math.round(Math.hypot(...((): [number, number] => { const [x, y] = toPlan(fit!.pose, s.point!.radar.x, s.point!.radar.y); return [x - s.x, y - s.y]; })()))} cm obok, poprawione</div>
                    </div>
                    <button className="p-btn p-btn--xs p-btn--outline" onClick={() => { removePoint(i); setJustSaved(null); setStep("points"); }}>Zbierz od nowa</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {step === "points" && justSaved !== null && (
          <div className="p-sheet-fixed">
            <div className="p-row" style={{ gap: 12 }}>
              <span style={{ width: 44, height: 44, flex: "none", borderRadius: "50%", background: "var(--p-ok-bg)", color: "var(--p-ok-ink)", display: "grid", placeItems: "center" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
              </span>
              <div>
                <div style={{ fontWeight: 800, fontSize: 18 }}>Punkt {justSaved} zapisany</div>
                <div className="p-muted">Od teraz poprawiam odczyty radaru w tej okolicy.</div>
              </div>
            </div>
            <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--p-bg)", fontSize: 13, fontWeight: 700 }}>
              {done < MIN_POINTS
                ? `Jeszcze ${MIN_POINTS - done} ${MIN_POINTS - done === 1 ? "punkt" : "punkty"} do minimum.`
                : current
                ? "Masz już minimum. Każdy kolejny punkt poprawia dokładność w swojej okolicy."
                : "To był ostatni punkt. Czas sprawdzić, czy kropka idzie za Tobą."}
            </div>
            <div className="p-grid2">
              <button className="p-btn p-btn--outline" disabled={done < MIN_POINTS} onClick={() => setStep("check")}>Sprawdź teraz</button>
              {current
                ? <button className="p-btn" onClick={() => setJustSaved(null)}>Punkt {currentIdx + 1} ›</button>
                : <button className="p-btn" onClick={addSpot}>Dodaj punkt</button>}
            </div>
          </div>
        )}
      </IonContent>
    </IonPage>
  );
}
