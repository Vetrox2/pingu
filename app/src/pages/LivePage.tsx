import {
  IonBadge,
  IonButton,
  IonCard,
  IonCardContent,
  IonChip,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonPage,
  IonText,
  IonTitle,
  IonToggle,
  IonToolbar,
  useIonViewDidEnter,
  useIonViewDidLeave,
} from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { inMask, poseFromHeading, toPlan, type Pose } from "@shared/geometry.ts";
import { PlanCanvas } from "../components/PlanCanvas";
import { api } from "../lib/api";
import { formatAgo, useOnline, usePlan, useSession } from "../lib/hooks";
import { TrailKeeper, useLiveFrames, usePageVisible } from "../lib/live";

const RAW_POSE: Pose = poseFromHeading(0, 0, 0);
const RAW_BOUNDS = { minX: -520, minY: -620, maxX: 520, maxY: 30 };
const EMPTY_LAYOUT = { outline: [], furniture: [] };

export default function LivePage() {
  const qc = useQueryClient();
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
  const pose: Pose | null = cal ? { tx: cal.tx_cm, ty: cal.ty_cm, theta: cal.theta_rad, mirrored: cal.mirrored } : null;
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
  }, [frame, now]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = session.data;
  const setAway = async (on: boolean) => {
    await api.updateSettings({ away_mode: on });
    qc.invalidateQueries({ queryKey: ["session"] });
  };
  const answer = async (a: "me" | "not_me") => {
    if (!s?.pending_alert) return;
    await api.answerAlert(s.pending_alert.id, a);
    qc.invalidateQueries({ queryKey: ["session"] });
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>{plan.data?.name ?? "Na żywo"}</IonTitle>
          {s && (
            <IonChip slot="end" color={s.radar.online ? "success" : "danger"}>
              {s.radar.online ? "Radar online" : "Radar offline"}
            </IonChip>
          )}
        </IonToolbar>
        {!online && (
          <IonToolbar color="warning">
            <IonText className="ion-padding-start">Brak połączenia z internetem</IonText>
          </IonToolbar>
        )}
      </IonHeader>
      <IonContent>
        <div className="page-column">
          {s?.pending_alert && (
            <IonCard color="danger">
              <IonCardContent>
                <strong>Ktoś jest w pokoju</strong> ({formatAgo(s.pending_alert.created_at)}). Czy to Ty?
                <div>
                  <IonButton size="small" color="light" onClick={() => answer("me")}>To ja</IonButton>
                  <IonButton size="small" fill="outline" color="light" onClick={() => answer("not_me")}>To nie ja</IonButton>
                </div>
              </IonCardContent>
            </IonCard>
          )}
          {!s?.active_plan_id && (
            <IonCard>
              <IonCardContent>
                Brak Aktywnego planu: pokazuję surowe dane radaru (radar na dole, patrzy w górę).
                <IonButton size="small" fill="clear" routerLink="/plans">Wybierz plan</IonButton>
              </IonCardContent>
            </IonCard>
          )}
          {s?.active_plan_id && rawMode && plan.data && (
            <IonCard>
              <IonCardContent>
                Plan nie ma Kalibracji: pozycje są w układzie radaru, bez Maski.
                <IonButton size="small" fill="clear" routerLink={`/plans/${plan.data.id}/calibrate`}>Kalibruj</IonButton>
              </IonCardContent>
            </IonCard>
          )}
          <div className="canvas-card grow">
            <PlanCanvas
              layout={rawMode ? EMPTY_LAYOUT : plan.data?.layout ?? EMPTY_LAYOUT}
              pose={pose ?? RAW_POSE}
              dots={dots}
              trails={trailLines}
              extraBounds={rawMode ? RAW_BOUNDS : undefined}
            />
          </div>
          <IonItem>
            <IonToggle checked={!!s?.away_mode} disabled={!s} onIonChange={(e) => setAway(e.detail.checked)}>
              <IonLabel>
                Tryb poza domem
                <p>{s?.away_mode ? `od ${formatAgo(s.away_since)}` : "powiadomienie, gdy radar kogoś wykryje"}</p>
              </IonLabel>
            </IonToggle>
          </IonItem>
          <div className="toolbar-row muted">
            <span>Podgląd: {status === "listening" ? "na żywo" : status === "starting" ? "łączenie…" : status === "error" ? "błąd" : "wstrzymany"}</span>
            {latencyMs !== null && status === "listening" && <IonBadge color="medium">opóźnienie {latencyMs} ms</IonBadge>}
            <span>Osoby: {dots.length}</span>
            {s && <span>ostatni sygnał: {formatAgo(s.radar.last_seen_at)}</span>}
          </div>
        </div>
      </IonContent>
    </IonPage>
  );
}
