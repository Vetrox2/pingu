import {
  IonButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonPage,
  IonTitle,
  IonToolbar,
  useIonAlert,
  useIonToast,
} from "@ionic/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { APP_VERSION } from "../lib/config";
import { formatAgo } from "../lib/hooks";
import { enablePush, pushSupported } from "../lib/push";
import { clearAccessCode, getFlag, setFlag } from "../lib/storage";

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`;

export default function SettingsPage() {
  const [presentAlert] = useIonAlert();
  const [toast] = useIonToast();
  const [pushOn, setPushOn] = useState(false);
  const diag = useQuery({ queryKey: ["diagnostics"], queryFn: api.diagnostics, refetchInterval: 30_000 });
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: api.alerts });

  useEffect(() => {
    getFlag("push").then(setPushOn);
  }, []);

  const turnOnPush = async () => {
    try {
      const ok = await enablePush();
      await setFlag("push", ok);
      setPushOn(ok);
      toast({ message: ok ? "Powiadomienia włączone" : "Brak zgody na powiadomienia", duration: 2000, position: "top" });
    } catch (e) {
      toast({ message: `Błąd: ${(e as Error).message}`, duration: 3000, color: "danger", position: "top" });
    }
  };

  const logout = () =>
    presentAlert({
      header: "Wylogować?",
      message: "Aplikacja zapomni Kod dostępu na tym urządzeniu.",
      buttons: [
        "Anuluj",
        {
          text: "Wyloguj",
          role: "destructive",
          handler: async () => {
            await clearAccessCode();
            window.location.reload();
          },
        },
      ],
    });

  const r = diag.data?.radar;
  const st = diag.data?.stats;

  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          <IonTitle>Ustawienia</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <IonList>
          <IonListHeader>Powiadomienia</IonListHeader>
          <IonItem>
            <IonLabel>
              Push na tym telefonie
              <p>{pushSupported() ? (pushOn ? "włączone" : "wyłączone: jeśli przycisk nie pyta o zgodę, włącz powiadomienia dla Pingu w ustawieniach Androida") : "dostępne tylko w aplikacji Android"}</p>
            </IonLabel>
            {pushSupported() && (
              <IonButton slot="end" onClick={turnOnPush}>
                {pushOn ? "Zarejestruj ponownie" : "Włącz"}
              </IonButton>
            )}
          </IonItem>

          <IonListHeader>Radar</IonListHeader>
          <IonItem>
            <IonLabel>Ostatni sygnał</IonLabel>
            <IonNote slot="end">{r ? formatAgo(r.last_seen_at) : "…"}</IonNote>
          </IonItem>
          <IonItem>
            <IonLabel>Firmware / Wi-Fi</IonLabel>
            <IonNote slot="end">{r?.firmware ?? "?"} · {r?.rssi_dbm ?? "?"} dBm</IonNote>
          </IonItem>
          <IonItem>
            <IonLabel>Czas pracy od restartu</IonLabel>
            <IonNote slot="end">{r?.uptime_s != null ? `${Math.round(r.uptime_s / 60)} min` : "?"}</IonNote>
          </IonItem>

          <IonListHeader>Baza danych (limit darmowy: 500 MB)</IonListHeader>
          <IonItem>
            <IonLabel>Cała baza / Historia ruchu</IonLabel>
            <IonNote slot="end">{st ? `${mb(st.db_bytes)} / ${mb(st.history_bytes)}` : "…"}</IonNote>
          </IonItem>
          <IonItem>
            <IonLabel>Nagrania / paczki</IonLabel>
            <IonNote slot="end">{st ? `${st.recordings} / ${st.batches}` : "…"}</IonNote>
          </IonItem>

          <IonListHeader>Ostatnie alerty</IonListHeader>
          {alerts.data?.length === 0 && <IonItem><IonLabel className="muted">Brak</IonLabel></IonItem>}
          {alerts.data?.slice(0, 10).map((a) => (
            <IonItem key={a.id}>
              <IonLabel>
                {a.kind === "presence" ? "Ktoś był w pokoju" : "Radar padł"}
                <p>{new Date(a.created_at).toLocaleString("pl-PL")}{a.answer ? ` · ${a.answer === "me" ? "to ja" : "to nie ja"}` : ""}</p>
              </IonLabel>
            </IonItem>
          ))}

          <IonListHeader>Aplikacja</IonListHeader>
          <IonItem>
            <IonLabel>Wersja</IonLabel>
            <IonNote slot="end">{APP_VERSION}</IonNote>
          </IonItem>
          <IonItem button onClick={logout}>
            <IonLabel color="danger">Zapomnij Kod dostępu</IonLabel>
          </IonItem>
        </IonList>
      </IonContent>
    </IonPage>
  );
}
