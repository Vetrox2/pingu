import { IonContent, IonPage, IonSpinner, useIonRouter, useIonToast } from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { poseFromCalibration, type Furniture, type Layout, type Rect } from "@shared/geometry.ts";
import { PlanCanvas, SNAP_CM } from "../components/PlanCanvas";
import { Icon, Stepper } from "../components/Ui";
import { api } from "../lib/api";
import { usePlan } from "../lib/hooks";

const S = { fill: "none", stroke: "currentColor", strokeWidth: 2 } as const;
const PALETTE: { kind: string; label: string; w: number; h: number; icon: ReactNode }[] = [
  { kind: "room", label: "Pokój", w: 300, h: 300, icon: <rect x="3" y="4" width="18" height="16" rx="2" {...S} /> },
  { kind: "bed", label: "Łóżko", w: 140, h: 200, icon: <><rect x="5" y="3" width="14" height="18" rx="2" {...S} /><rect x="7" y="5" width="10" height="4" rx="1" {...S} /></> },
  { kind: "desk", label: "Biurko", w: 120, h: 60, icon: <><rect x="3" y="8" width="18" height="8" rx="1.5" {...S} /><circle cx="12" cy="19" r="1.6" {...S} /></> },
  { kind: "wardrobe", label: "Szafa", w: 100, h: 60, icon: <><rect x="4" y="7" width="16" height="10" rx="1.5" {...S} /><path d="M12 7v10" {...S} /></> },
  { kind: "sofa", label: "Kanapa", w: 200, h: 90, icon: <><rect x="3" y="9" width="18" height="8" rx="3" {...S} /><path d="M5 9V7h14v2" {...S} /></> },
  { kind: "table", label: "Stół", w: 80, h: 80, icon: <circle cx="12" cy="12" r="7" {...S} /> },
  { kind: "chair", label: "Krzesło", w: 45, h: 45, icon: <rect x="7" y="7" width="10" height="10" rx="2" {...S} /> },
];

const roundSnap = (v: number) => Math.round(v / SNAP_CM) * SNAP_CM;

const tile: React.CSSProperties = {
  height: 64, borderRadius: 18, border: 0, background: "var(--p-surface)", color: "var(--p-ink)", font: "inherit",
  fontSize: 12, fontWeight: 700, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, cursor: "pointer",
};

export default function PlanEditorPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const router = useIonRouter();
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
        <IonContent className="ion-padding ion-text-center"><IonSpinner /></IonContent>
      </IonPage>
    );
  }

  const all: (Rect | Furniture)[] = [...layout.outline, ...layout.furniture];
  const selected = all.find((r) => r.id === selectedId) ?? null;
  const selectedFurniture = selected ? layout.furniture.find((f) => f.id === selected.id) ?? null : null;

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

  const save = async (): Promise<boolean> => {
    setSaving(true);
    try {
      await api.updatePlan(id, { name: name.trim() || "Plan", layout });
      setDirty(false);
      qc.invalidateQueries({ queryKey: ["plan", id] });
      qc.invalidateQueries({ queryKey: ["plans"] });
      toast({ message: "Zapisano", duration: 1200, position: "top" });
      return true;
    } catch (e) {
      toast({ message: `Nie zapisano: ${(e as Error).message}`, duration: 3000, color: "danger", position: "top" });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const cal = plan.data?.calibration;

  return (
    <IonPage>
      <IonContent>
        <div className="p-page">
          <header className="p-head" style={{ gap: 8 }}>
            <button className="p-icon-btn" aria-label="Wstecz" onClick={() => router.push("/plans", "back")}><Icon name="back" size={22} /></button>
            <input
              aria-label="Nazwa planu"
              value={name}
              onChange={(e) => { setName(e.target.value); setDirty(true); }}
              style={{ flex: 1, minWidth: 0, border: 0, background: "transparent", font: "inherit", fontSize: 20, fontWeight: 800, color: "var(--p-ink)" }}
            />
            <button className="p-btn p-btn--sm" onClick={() => save()} disabled={saving || !dirty}>{dirty ? "Zapisz" : "Zapisano"}</button>
          </header>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
            {PALETTE.map((p) => (
              <button key={p.kind} className="p-tile--link" style={tile} onClick={() => add(p)}>
                <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" style={{ color: "var(--p-primary)" }}>{p.icon}</svg>
                {p.label}
              </button>
            ))}
            <button
              className="p-tile--link"
              style={{ ...tile, background: "var(--p-primary-soft)", fontWeight: 800 }}
              disabled={saving}
              onClick={async () => {
                // kalibracja liczy się na zapisanym planie, więc niezapisane zmiany zapisujemy po drodze
                if (dirty && !(await save())) return;
                router.push(`/plans/${id}/calibrate`);
              }}
            >
              <Icon name="radar" size={24} width={2} />
              {dirty ? "Zapisz i kalibruj" : "Kalibruj"}
            </button>
          </div>

          <div className="p-plan p-plan--grow" style={{ minHeight: 280 }}>
            <PlanCanvas
              layout={layout}
              pose={cal ? poseFromCalibration(cal) : null}
              editable
              selectedId={selectedId}
              onSelect={setSelectedId}
              onLayoutChange={commit}
              viewKey={viewKey}
            />
            <div style={{ position: "absolute", right: 10, top: 10, display: "flex", gap: 6 }}>
              <button className="p-icon-btn" style={{ background: "var(--p-bg)" }} aria-label="Cofnij" disabled={index === 0} onClick={() => { setIndex(index - 1); setDirty(true); }}><Icon name="undo" size={18} /></button>
              <button className="p-icon-btn" style={{ background: "var(--p-bg)" }} aria-label="Ponów" disabled={index >= history.length - 1} onClick={() => { setIndex(index + 1); setDirty(true); }}><Icon name="redo" size={18} /></button>
              <button className="p-icon-btn" style={{ background: "var(--p-bg)" }} aria-label="Dopasuj widok" onClick={() => setViewKey((k) => k + 1)}><Icon name="fit" size={18} /></button>
            </div>
          </div>

          <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12, borderRadius: 26 }}>
            {selected ? (
              <>
                <div className="p-row">
                  <div className="p-grow">
                    {selectedFurniture ? (
                      <input
                        aria-label="Nazwa elementu"
                        value={selectedFurniture.label}
                        onChange={(e) => patchSelected({ label: e.target.value })}
                        style={{ width: "100%", border: 0, background: "transparent", font: "inherit", fontSize: 18, fontWeight: 800, color: "var(--p-ink)", padding: 0 }}
                      />
                    ) : (
                      <div style={{ fontSize: 18, fontWeight: 800 }}>Pokój</div>
                    )}
                    <div className="p-muted">przeciągnij albo ustaw wymiary · krok {SNAP_CM} cm</div>
                  </div>
                  <button className="p-icon-btn" style={{ background: "var(--p-bg)" }} aria-label="Obróć o 90°" onClick={() => patchSelected({ rot: (selected.rot + 90) % 360 })}><Icon name="rotate" /></button>
                  <button className="p-icon-btn" style={{ background: "var(--p-danger-bg)", color: "var(--p-danger-btn)" }} aria-label="Usuń element" onClick={removeSelected}><Icon name="trash" /></button>
                </div>
                <div className="p-grid2">
                  <Stepper label="szerokość" value={selected.w} min={10} onChange={(w) => patchSelected({ w })} />
                  <Stepper label="długość" value={selected.h} min={10} onChange={(h) => patchSelected({ h })} />
                  <Stepper label="od lewej" value={selected.x} min={-2000} onChange={(x) => patchSelected({ x })} />
                  <Stepper label="od góry" value={selected.y} min={-2000} onChange={(y) => patchSelected({ y })} />
                </div>
              </>
            ) : (
              <div className="p-muted" style={{ fontSize: 14, lineHeight: 1.45 }}>
                Stuknij kafelek, żeby dodać element, a potem stuknij go na planie, żeby zmienić rozmiar.
                Pokój w kształcie L złożysz z dwóch „Pokojów”.
                {dirty && <strong style={{ display: "block", color: "var(--p-warm-sub)", marginTop: 6 }}>Masz niezapisane zmiany.</strong>}
              </div>
            )}
          </section>
        </div>
      </IonContent>
    </IonPage>
  );
}
