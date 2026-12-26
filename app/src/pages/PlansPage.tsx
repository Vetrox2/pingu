import { IonContent, IonItem, IonItemOption, IonItemOptions, IonItemSliding, IonPage, useIonAlert, useIonRouter } from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { fitQuality } from "@shared/geometry.ts";
import { Icon, MiniPlan, outlineSize } from "../components/Ui";
import { api } from "../lib/api";
import { formatAgo, usePlans, useSession } from "../lib/hooks";
import type { Plan } from "../lib/types";

function calibrationLine(p: Plan) {
  const c = p.calibration_summary;
  if (!c) return <span style={{ color: "var(--p-warm-sub)", fontWeight: 700 }}>Bez kalibracji</span>;
  const q = fitQuality(c.rms_error_cm);
  const color = q === "dobra" ? "var(--p-ok-ink)" : q === "średnia" ? "var(--p-muted)" : "var(--p-danger-sub)";
  return <span style={{ color, fontWeight: 700 }}>Kalibracja {q} · {Math.round(c.rms_error_cm)} cm</span>;
}

export default function PlansPage() {
  const qc = useQueryClient();
  const plans = usePlans();
  const session = useSession();
  const [presentAlert] = useIonAlert();
  const router = useIonRouter();
  const activeId = session.data?.active_plan_id;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["plans"] });
    qc.invalidateQueries({ queryKey: ["session"] });
  };

  const create = () =>
    presentAlert({
      header: "Nowy plan",
      inputs: [{ name: "name", placeholder: "np. Mój pokój" }],
      buttons: [
        "Anuluj",
        {
          text: "Utwórz",
          handler: async (v: { name: string }) => {
            if (!v.name?.trim()) return false;
            const p = await api.createPlan(v.name.trim(), {
              outline: [{ id: crypto.randomUUID(), x: 0, y: 0, w: 300, h: 400, rot: 0 }],
              furniture: [],
            });
            refresh();
            router.push(`/plans/${p.id}`);
          },
        },
      ],
    });

  const remove = (id: string, name: string) =>
    presentAlert({
      header: `Usunąć „${name}”?`,
      message: "Zniknie plan i jego kalibracja. Historia ruchu zostanie, ale bez przypisania do planu.",
      buttons: [
        "Anuluj",
        { text: "Usuń", role: "destructive", handler: async () => { await api.deletePlan(id); refresh(); } },
      ],
    });

  const activate = async (id: string) => {
    await api.updateSettings({ active_plan_id: id });
    refresh();
  };

  return (
    <IonPage>
      <IonContent>
        <div className="p-page">
          <header className="p-head">
            <h1 className="p-title">Plany</h1>
            <button className="p-btn p-btn--sm" onClick={create}><Icon name="plus" size={18} width={2.6} />Nowy plan</button>
          </header>
          <p className="p-muted" style={{ margin: "0 4px", fontSize: 14 }}>Aktywny plan to pomieszczenie, w którym teraz stoi radar.</p>

          {plans.isError && <p className="p-muted">Nie udało się pobrać planów.</p>}
          {plans.data?.length === 0 && (
            <div className="p-card" style={{ textAlign: "center" }}>
              <h3>Nie masz jeszcze planów</h3>
              <p className="p-muted">Narysuj pokój, w którym stoi radar.</p>
              <button className="p-btn p-btn--sm" onClick={create}>Utwórz pierwszy plan</button>
            </div>
          )}

          <div className="p-list" style={{ gap: 10 }}>
            {plans.data?.map((p) => {
              const active = p.id === activeId;
              const size = outlineSize(p.layout);
              return (
                <IonItemSliding key={p.id} style={{ borderRadius: 24 }}>
                  <IonItem lines="none" style={{ "--background": "transparent", "--padding-start": "0", "--inner-padding-end": "0", "--min-height": "0" } as React.CSSProperties}>
                  <div
                    role="link"
                    tabIndex={0}
                    onClick={() => router.push(`/plans/${p.id}`)}
                    onKeyDown={(e) => e.key === "Enter" && router.push(`/plans/${p.id}`)}
                    style={{ flex: 1, display: "flex", gap: 14, padding: 12, borderRadius: 24, background: "var(--p-surface)", border: `3px solid ${active ? "var(--p-sky)" : "transparent"}`, cursor: "pointer" }}
                  >
                    <MiniPlan layout={p.layout} />
                    <div className="p-grow" style={{ display: "flex", flexDirection: "column", gap: 4, justifyContent: "center" }}>
                      <div className="p-row" style={{ gap: 8 }}>
                        <strong style={{ fontSize: 17 }}>{p.name}</strong>
                        {active && <span className="p-chip p-chip--sky" style={{ fontSize: 11, padding: "2px 8px" }}>AKTYWNY</span>}
                      </div>
                      <div className="p-muted">
                        {size ? `${size.w} × ${size.h} cm` : "bez obrysu"} · {p.layout.furniture.length} mebli · {formatAgo(p.updated_at)}
                      </div>
                      <div style={{ fontSize: 13 }}>{calibrationLine(p)}</div>
                    </div>
                    {!active && (
                      <button
                        className="p-icon-btn"
                        aria-label="Ustaw jako aktywny"
                        style={{ alignSelf: "center", background: "var(--p-bg)", color: "var(--p-soft)" }}
                        onClick={(e) => { e.stopPropagation(); activate(p.id); }}
                      >
                        <Icon name="star" />
                      </button>
                    )}
                  </div>
                  </IonItem>
                  <IonItemOptions side="end">
                    <IonItemOption color="danger" onClick={() => remove(p.id, p.name)}>Usuń</IonItemOption>
                  </IonItemOptions>
                </IonItemSliding>
              );
            })}
          </div>
          {!!plans.data?.length && <p className="p-muted" style={{ textAlign: "center" }}>Przesuń plan w lewo, żeby go usunąć. Gwiazdka ustawia plan jako aktywny.</p>}
        </div>
      </IonContent>
    </IonPage>
  );
}
