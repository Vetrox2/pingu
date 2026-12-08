// Kreator Kalibracji: 1) Radar na Planie, 2) Punkty kontrolne, 3) wynik i zapis.
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonNote,
  IonPage,
  IonProgressBar,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonRouter,
  useIonToast,
  useIonViewDidEnter,
  useIonViewDidLeave,
} from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { fitPose, fitQuality, type Pose, toPlan } from "@shared/geometry.ts";
import { PlanCanvas, type CanvasMarker } from "../components/PlanCanvas";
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
    const avg = {
      x: chosen.reduce((s, t) => s + t[0], 0) / chosen.length,
      y: chosen.reduce((s, t) => s + t[1], 0) / chosen.length,
    };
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
      qc.invalidateQueries({ queryKey: ["plan", id] });
      toast({ message: "Kalibracja zapisana", duration: 1500, position: "top" });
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
      const [px, py] = toPlan(fit.pose, x, y);
      return { x: px, y: py };
    })
    : [];

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref={`/plans/${id}`} />
          </IonButtons>
          <IonTitle>Kalibracja: {plan.data.name}</IonTitle>
        </IonToolbar>
        <IonToolbar>
          <IonSegment value={step} onIonChange={(e) => setStep(e.detail.value as typeof step)}>
            <IonSegmentButton value="radar">1. Radar</IonSegmentButton>
            <IonSegmentButton value="points" disabled={!radarPos}>2. Punkty</IonSegmentButton>
            <IonSegmentButton value="result" disabled={!radarPos}>3. Wynik</IonSegmentButton>
          </IonSegment>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="page-column">
          <div className="canvas-card grow">
            <PlanCanvas
              layout={plan.data.layout}
              pose={step === "radar" ? null : fit?.pose ?? null}
              radarMarker={step === "radar" && radarPos ? { ...radarPos, headingDeg: heading } : null}
              markers={markers}
              dots={dots}
              onTap={onTap}
            />
          </div>

          {step === "radar" && (
            <div className="ion-padding-horizontal">
              <p className="muted">Stuknij na planie, gdzie stoi radar, i ustaw, w którą stronę patrzy (strzałka).</p>
              <IonItem lines="none">
                <IonLabel>Kierunek: {heading}°</IonLabel>
                <IonButton size="small" fill="outline" onClick={() => setHeading((heading + 270) % 360)}>−90°</IonButton>
                <IonButton size="small" fill="outline" onClick={() => setHeading((heading + 90) % 360)}>+90°</IonButton>
              </IonItem>
              <IonRange min={0} max={355} step={5} value={heading} onIonInput={(e) => setHeading(Number(e.detail.value))} />
              <IonButton expand="block" disabled={!radarPos} onClick={() => setStep("points")}>Dalej</IonButton>
            </div>
          )}

          {step === "points" && (
            <div className="ion-padding-horizontal">
              <p className="muted">
                Stań w miejscu w polu widzenia radaru, stuknij na planie, gdzie stoisz, i naciśnij „Zbieraj”.
                Przez 3 s kołysz się lub dreptaj w miejscu (radar gubi osobę nieruchomą). Zrób 2-3 punkty daleko od siebie.
              </p>
              {collectStart !== null && <IonProgressBar value={progress} />}
              <div className="toolbar-row">
                <IonButton disabled={!pending || collectStart !== null || status !== "listening"} onClick={startCollect}>
                  Zbieraj 3 s
                </IonButton>
                <IonButton fill="outline" disabled={points.length === 0} onClick={() => setStep("result")}>
                  Wynik
                </IonButton>
                <IonNote>{status === "listening" ? `widzę Cele: ${frame?.c.length ?? 0}` : "łączenie z radarem…"}</IonNote>
              </div>
              <IonList>
                {points.map((p, i) => (
                  <IonItem key={i}>
                    <IonLabel>
                      P{i + 1}: plan ({p.plan.x}, {p.plan.y}) cm · radar ({Math.round(p.radar.x)}, {Math.round(p.radar.y)}) mm
                      {fit && <p>odchyłka {fit.residualsCm[i]?.toFixed(1)} cm</p>}
                    </IonLabel>
                    <IonButton slot="end" fill="clear" color="danger" onClick={() => setPoints(points.filter((_, j) => j !== i))}>
                      Usuń
                    </IonButton>
                  </IonItem>
                ))}
              </IonList>
            </div>
          )}

          {step === "result" && fit && (
            <div className="ion-padding-horizontal">
              <h2>
                Błąd: {fit.rmsCm.toFixed(1)} cm ({fitQuality(fit.rmsCm)})
              </h2>
              <p className="muted">
                Kąt radaru: {((fit.pose.theta * 180) / Math.PI).toFixed(0)}°{fit.pose.mirrored ? ", oś X radaru odwrócona" : ""} ·
                punktów: {points.length}. Kropki na planie pokazują, gdzie radar widzi Cele przy tym dopasowaniu; przejdź się po pokoju i sprawdź.
              </p>
              <div className="toolbar-row">
                <IonButton onClick={save} disabled={saving}>Zapisz Kalibrację</IonButton>
                <IonButton fill="outline" onClick={() => setStep("points")}>Dodaj punkt</IonButton>
              </div>
            </div>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
