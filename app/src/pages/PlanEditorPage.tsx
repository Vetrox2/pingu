import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonPage,
  IonSpinner,
  IonTitle,
  IonToolbar,
  useIonToast,
} from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { arrowRedoOutline, arrowUndoOutline, expandOutline, refreshOutline, saveOutline, trashOutline } from "ionicons/icons";
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import type { Furniture, Layout, Rect } from "@shared/geometry.ts";
import { PlanCanvas, SNAP_CM } from "../components/PlanCanvas";
import { api } from "../lib/api";
import { usePlan } from "../lib/hooks";

const PALETTE: { kind: string; label: string; w: number; h: number }[] = [
  { kind: "room", label: "Pokój", w: 300, h: 300 },
  { kind: "bed", label: "Łóżko", w: 140, h: 200 },
  { kind: "desk", label: "Biurko", w: 120, h: 60 },
  { kind: "wardrobe", label: "Szafa", w: 100, h: 60 },
  { kind: "sofa", label: "Kanapa", w: 200, h: 90 },
  { kind: "table", label: "Stół", w: 80, h: 80 },
  { kind: "chair", label: "Krzesło", w: 45, h: 45 },
];

const roundSnap = (v: number) => Math.round(v / SNAP_CM) * SNAP_CM;

export default function PlanEditorPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const plan = usePlan(id);
  const [toast] = useIonToast();

  const [name, setName] = useState("");
  const [history, setHistory] = useState<Layout[]>([]);
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewKey, setViewKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (plan.data && history.length === 0) {
      setName(plan.data.name);
      setHistory([plan.data.layout]);
      setIndex(0);
      setViewKey((k) => k + 1);
    }
  }, [plan.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const layout = history[index];
  const commit = (next: Layout) => {
    const nextHistory = [...history.slice(0, index + 1), next].slice(-50);
    setHistory(nextHistory);
    setIndex(nextHistory.length - 1);
    setDirty(true);
  };

  if (!layout) {
    return (
      <IonPage>
        <IonContent className="ion-padding ion-text-center">
          <IonSpinner />
        </IonContent>
      </IonPage>
    );
  }

  const all: (Rect | Furniture)[] = [...layout.outline, ...layout.furniture];
  const selected = all.find((r) => r.id === selectedId) ?? null;
  const selectedIsFurniture = !!selected && layout.furniture.some((f) => f.id === selected.id);

  const add = (p: (typeof PALETTE)[number]) => {
    const anchor = layout.outline[0] ?? { x: 0, y: 0, w: 300, h: 300 };
    const x = roundSnap(anchor.x + anchor.w / 2 - p.w / 2);
    const y = roundSnap(anchor.y + anchor.h / 2 - p.h / 2);
    const newId = crypto.randomUUID();
    if (p.kind === "room") {
      const last = layout.outline[layout.outline.length - 1];
      const rx = last ? last.x + last.w : 0;
      commit({ ...layout, outline: [...layout.outline, { id: newId, x: rx, y: last?.y ?? 0, w: p.w, h: p.h, rot: 0 }] });
      setViewKey((k) => k + 1);
    } else {
      commit({ ...layout, furniture: [...layout.furniture, { id: newId, kind: p.kind, label: p.label, x, y, w: p.w, h: p.h, rot: 0 }] });
    }
    setSelectedId(newId);
  };

  const patchSelected = (patch: Partial<Furniture>) => {
    if (!selected) return;
    commit({
      outline: layout.outline.map((r) => (r.id === selected.id ? { ...r, ...patch } : r)),
      furniture: layout.furniture.map((r) => (r.id === selected.id ? { ...r, ...patch } : r)),
    });
  };

  const removeSelected = () => {
    if (!selected) return;
    commit({
      outline: layout.outline.filter((r) => r.id !== selected.id),
      furniture: layout.furniture.filter((r) => r.id !== selected.id),
    });
    setSelectedId(null);
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.updatePlan(id, { name: name.trim() || "Plan", layout });
      setDirty(false);
      qc.invalidateQueries({ queryKey: ["plan", id] });
      qc.invalidateQueries({ queryKey: ["plans"] });
      toast({ message: "Zapisano", duration: 1200, position: "top" });
    } catch (e) {
      toast({ message: `Nie zapisano: ${(e as Error).message}`, duration: 3000, color: "danger", position: "top" });
    } finally {
      setSaving(false);
    }
  };

  const numField = (label: string, key: "x" | "y" | "w" | "h") => (
    <IonInput
      key={`${selected?.id}-${key}`}
      label={label}
      labelPlacement="stacked"
      type="number"
      fill="outline"
      value={selected ? selected[key] : ""}
      onIonChange={(e) => {
        const v = Number(e.detail.value);
        if (Number.isFinite(v)) patchSelected({ [key]: key === "w" || key === "h" ? Math.max(10, v) : v });
      }}
    />
  );

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonButtons slot="start">
            <IonBackButton defaultHref="/plans" />
          </IonButtons>
          <IonTitle>
            <IonInput value={name} aria-label="Nazwa planu" onIonInput={(e) => { setName(String(e.detail.value ?? "")); setDirty(true); }} />
          </IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={save} disabled={saving || !dirty}>
              <IonIcon slot="icon-only" icon={saveOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
        <IonToolbar>
          <div className="toolbar-row">
            {PALETTE.map((p) => (
              <IonButton key={p.kind} size="small" fill="outline" onClick={() => add(p)}>
                {p.label}
              </IonButton>
            ))}
          </div>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="page-column">
          <div className="canvas-card grow">
            <PlanCanvas
              layout={layout}
              pose={plan.data?.calibration ? {
                tx: plan.data.calibration.tx_cm,
                ty: plan.data.calibration.ty_cm,
                theta: plan.data.calibration.theta_rad,
                mirrored: plan.data.calibration.mirrored,
              } : null}
              editable
              selectedId={selectedId}
              onSelect={setSelectedId}
              onLayoutChange={commit}
              viewKey={viewKey}
            />
          </div>
          <div className="toolbar-row">
            <IonButton size="small" fill="clear" disabled={index === 0} onClick={() => { setIndex(index - 1); setDirty(true); }}>
              <IonIcon slot="icon-only" icon={arrowUndoOutline} />
            </IonButton>
            <IonButton size="small" fill="clear" disabled={index >= history.length - 1} onClick={() => { setIndex(index + 1); setDirty(true); }}>
              <IonIcon slot="icon-only" icon={arrowRedoOutline} />
            </IonButton>
            <IonButton size="small" fill="clear" onClick={() => setViewKey((k) => k + 1)} aria-label="Dopasuj widok">
              <IonIcon slot="icon-only" icon={expandOutline} />
            </IonButton>
            {selected && (
              <>
                <IonButton size="small" fill="clear" onClick={() => patchSelected({ rot: (selected.rot + 90) % 360 })} aria-label="Obróć o 90°">
                  <IonIcon slot="icon-only" icon={refreshOutline} />
                </IonButton>
                <IonButton size="small" fill="clear" color="danger" onClick={removeSelected} aria-label="Usuń element">
                  <IonIcon slot="icon-only" icon={trashOutline} />
                </IonButton>
              </>
            )}
            <span className="grow" />
            <IonButton size="small" routerLink={`/plans/${id}/calibrate`} disabled={dirty}>
              Kalibruj
            </IonButton>
          </div>
          {selected ? (
            <>
              {selectedIsFurniture && (
                <div className="toolbar-row">
                  <IonInput
                    key={`${selected.id}-label`}
                    label="Nazwa"
                    labelPlacement="stacked"
                    fill="outline"
                    value={(selected as Furniture).label}
                    onIonChange={(e) => patchSelected({ label: String(e.detail.value ?? "") })}
                  />
                </div>
              )}
              <div className="num-grid">
                {numField("X [cm]", "x")}
                {numField("Y [cm]", "y")}
                {numField("Szer. [cm]", "w")}
                {numField("Dł. [cm]", "h")}
              </div>
            </>
          ) : (
            <p className="muted ion-padding-horizontal">
              Dodaj element z paska u góry. Stuknij element, żeby zmienić rozmiar uchwytami albo wpisać wymiary w cm (siatka {SNAP_CM} cm).
              Pokój w kształcie L złożysz z dwóch prostokątów „Pokój”.
            </p>
          )}
          {dirty && <p className="muted ion-padding-horizontal">Niezapisane zmiany: zapisz przed Kalibracją.</p>}
        </div>
      </IonContent>
    </IonPage>
  );
}
