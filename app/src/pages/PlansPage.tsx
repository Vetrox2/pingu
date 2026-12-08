import {
  IonBadge,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonItemOption,
  IonItemOptions,
  IonItemSliding,
  IonLabel,
  IonList,
  IonPage,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonRouter,
} from "@ionic/react";
import { useQueryClient } from "@tanstack/react-query";
import { addOutline, star, starOutline } from "ionicons/icons";
import { api } from "../lib/api";
import { usePlans, useSession } from "../lib/hooks";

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
      message: "Zniknie plan i jego Kalibracja. Historia ruchu zostanie, ale bez przypisania do planu.",
      buttons: [
        "Anuluj",
        {
          text: "Usuń",
          role: "destructive",
          handler: async () => {
            await api.deletePlan(id);
            refresh();
          },
        },
      ],
    });

  const activate = async (id: string) => {
    await api.updateSettings({ active_plan_id: id });
    refresh();
  };

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>Plany</IonTitle>
          <IonButtons slot="end">
            <IonButton onClick={create}>
              <IonIcon slot="icon-only" icon={addOutline} />
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        {plans.isError && <p className="ion-padding muted">Nie udało się pobrać planów.</p>}
        {plans.data?.length === 0 && <p className="ion-padding muted">Nie masz jeszcze planów. Dodaj pierwszy przyciskiem +.</p>}
        <IonList>
          {plans.data?.map((p) => (
            <IonItemSliding key={p.id}>
              <IonItem button routerLink={`/plans/${p.id}`} detail>
                <IonButton
                  slot="start"
                  fill="clear"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    activate(p.id);
                  }}
                  aria-label="Ustaw jako aktywny"
                >
                  <IonIcon slot="icon-only" icon={p.id === activeId ? star : starOutline} />
                </IonButton>
                <IonLabel>
                  {p.name}
                  <p>{p.layout.furniture.length} mebli · zmieniony {new Date(p.updated_at).toLocaleDateString("pl-PL")}</p>
                </IonLabel>
                {p.id === activeId && <IonBadge slot="end">aktywny</IonBadge>}
              </IonItem>
              <IonItemOptions side="end">
                <IonItemOption color="danger" onClick={() => remove(p.id, p.name)}>Usuń</IonItemOption>
              </IonItemOptions>
            </IonItemSliding>
          ))}
        </IonList>
        <p className="ion-padding muted">Gwiazdka = Aktywny plan (pomieszczenie, w którym stoi radar). Przesuń w lewo, aby usunąć.</p>
      </IonContent>
    </IonPage>
  );
}
