import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonPage,
  IonRange,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from "@ionic/react";
import { useQuery } from "@tanstack/react-query";
import { pause, play } from "ionicons/icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { PlanCanvas } from "../components/PlanCanvas";
import { api } from "../lib/api";
import { usePlan, usePlans, useSession } from "../lib/hooks";
import { positionsAt, timeSpan } from "../lib/playback";
import type { Recording } from "../lib/types";

const EMPTY_LAYOUT = { outline: [], furniture: [] };
const SPEEDS = [1, 4, 16];
const RANGES = [
  { key: "24h", label: "24 h", ms: 24 * 3600_000 },
  { key: "7d", label: "7 dni", ms: 7 * 24 * 3600_000 },
  { key: "30d", label: "30 dni", ms: 30 * 24 * 3600_000 },
];

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const time = (ms: number) => new Date(ms).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

function Player({ recording, layout }: { recording: Recording; layout: React.ComponentProps<typeof PlanCanvas>["layout"] }) {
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

  if (data.isLoading) return <IonSpinner />;
  return (
    <>
      <div className="canvas-card grow">
        <PlanCanvas layout={layout} dots={dots} />
      </div>
      {!hasPlanCoords && <p className="muted ion-padding-horizontal">To Nagranie powstało bez Kalibracji: brak pozycji na Planie.</p>}
      <div className="toolbar-row">
        <IonButton size="small" onClick={() => { if (t >= end) setT(start); setPlaying(!playing); }}>
          <IonIcon slot="icon-only" icon={playing ? pause : play} />
        </IonButton>
        {SPEEDS.map((s) => (
          <IonButton key={s} size="small" fill={s === speed ? "solid" : "outline"} onClick={() => setSpeed(s)}>
            {s}×
          </IonButton>
        ))}
        <span className="muted">{time(t || start)} / {time(end)}</span>
      </div>
      <IonRange
        className="ion-padding-horizontal"
        min={start}
        max={Math.max(end, start + 1)}
        step={100}
        value={t}
        onIonInput={(e) => { setPlaying(false); setT(Number(e.detail.value)); }}
        aria-label="Pozycja w nagraniu"
      />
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
  const [day, setDay] = useState(todayIso());
  const [range, setRange] = useState(RANGES[0]);
  const [selected, setSelected] = useState<Recording | null>(null);

  const dayStart = new Date(`${day}T00:00:00`);
  const dayEnd = new Date(dayStart.getTime() + 24 * 3600_000);
  const recordings = useQuery({
    queryKey: ["recordings", effectivePlanId, day],
    enabled: mode === "recordings" && !!effectivePlanId,
    queryFn: () => api.recordings(dayStart, dayEnd, effectivePlanId ?? undefined),
  });
  const heat = useQuery({
    queryKey: ["heatmap", effectivePlanId, range.key],
    enabled: mode === "heatmap" && !!effectivePlanId,
    queryFn: () => api.heatmap(effectivePlanId!, new Date(Date.now() - range.ms), new Date()),
  });

  const layout = plan.data?.layout ?? EMPTY_LAYOUT;

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>Historia</IonTitle>
        </IonToolbar>
        <IonToolbar>
          <IonSegment value={mode} onIonChange={(e) => setMode(e.detail.value as typeof mode)}>
            <IonSegmentButton value="recordings">Nagrania</IonSegmentButton>
            <IonSegmentButton value="heatmap">Mapa cieplna</IonSegmentButton>
          </IonSegment>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="page-column">
          <IonItem>
            <IonSelect
              label="Plan"
              value={effectivePlanId}
              onIonChange={(e) => { setPlanId(e.detail.value); setSelected(null); }}
            >
              {plans.data?.map((p) => (
                <IonSelectOption key={p.id} value={p.id}>{p.name}</IonSelectOption>
              ))}
            </IonSelect>
          </IonItem>

          {mode === "recordings" && (
            <>
              <IonItem>
                <IonInput label="Dzień" type="date" value={day} onIonChange={(e) => { setDay(String(e.detail.value)); setSelected(null); }} />
              </IonItem>
              {selected ? (
                <>
                  <IonButton fill="clear" size="small" onClick={() => setSelected(null)}>← Lista nagrań</IonButton>
                  <Player recording={selected} layout={layout} />
                </>
              ) : (
                <IonList>
                  {recordings.isLoading && <IonSpinner />}
                  {recordings.data?.length === 0 && <p className="ion-padding muted">Brak Nagrań tego dnia.</p>}
                  {recordings.data?.map((r) => {
                    const dur = Math.max(1, Math.round((Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000));
                    return (
                      <IonItem key={r.id} button detail onClick={() => setSelected(r)}>
                        <IonLabel>
                          {time(Date.parse(r.started_at))}–{time(Date.parse(r.ended_at))}
                          <p>{dur >= 60 ? `${Math.round(dur / 60)} min` : `${dur} s`} · do {r.max_targets} os.</p>
                        </IonLabel>
                      </IonItem>
                    );
                  })}
                </IonList>
              )}
            </>
          )}

          {mode === "heatmap" && (
            <>
              <div className="toolbar-row">
                {RANGES.map((r) => (
                  <IonButton key={r.key} size="small" fill={r.key === range.key ? "solid" : "outline"} onClick={() => setRange(r)}>
                    {r.label}
                  </IonButton>
                ))}
                {heat.isFetching && <IonSpinner name="dots" />}
              </div>
              <div className="canvas-card grow">
                <PlanCanvas layout={layout} heat={heat.data ?? null} />
              </div>
              <p className="muted ion-padding-horizontal">Im czerwieniej, tym częściej ktoś tam był (kratki 20 × 20 cm).</p>
            </>
          )}
        </div>
      </IonContent>
    </IonPage>
  );
}
