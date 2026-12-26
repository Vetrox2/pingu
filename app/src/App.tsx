import {
  IonAlert,
  IonApp,
  IonContent,
  IonIcon,
  IonLabel,
  IonRouterOutlet,
  IonSpinner,
  IonTabBar,
  IonTabButton,
  IonTabs,
  IonToast,
  setupIonicReact,
} from "@ionic/react";
import { IonReactRouter } from "@ionic/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { radioOutline, settingsOutline, gridOutline, timeOutline } from "ionicons/icons";
import { useEffect, useState } from "react";
import { Redirect, Route } from "react-router-dom";
import { api, setAccessCode, setUnauthorizedHandler } from "./lib/api";
import { configMissing } from "./lib/config";
import { enablePush, initPushListeners } from "./lib/push";
import { applyNow, initUpdater, type PendingUpdate } from "./lib/updater";
import { clearAccessCode, loadAccessCode, setFlag } from "./lib/storage";
import AccessPage from "./pages/AccessPage";
import CalibrationPage from "./pages/CalibrationPage";
import HistoryPage from "./pages/HistoryPage";
import LivePage from "./pages/LivePage";
import PlanEditorPage from "./pages/PlanEditorPage";
import PlansPage from "./pages/PlansPage";
import SettingsPage from "./pages/SettingsPage";

setupIonicReact({ mode: "md" });

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 10_000 } },
});

const basename = import.meta.env.BASE_URL.replace(/\/$/, "");

/** Dialog po stuknięciu w powiadomienie „Ktoś jest w pokoju”. */
function AlertHost() {
  const [alert, setAlert] = useState<{ id: number; kind: string } | null>(null);
  useEffect(() => {
    // słuchacze najpierw (stuknięcie w powiadomienie przy zimnym starcie), potem zgoda i rejestracja:
    // przy pierwszym uruchomieniu Android pokaże pytanie, później tylko odświeża token FCM
    initPushListeners((a) => setAlert(a))
      .then(() => enablePush())
      .then((ok) => setFlag("push", ok))
      .catch((e) => console.error("push:", e));
  }, []);
  const answer = (a: "me" | "not_me") => {
    if (!alert) return;
    api.answerAlert(alert.id, a).then(() => queryClient.invalidateQueries({ queryKey: ["session"] }));
  };
  return (
    <IonAlert
      isOpen={!!alert && alert.kind === "presence"}
      onDidDismiss={() => setAlert(null)}
      header="Ktoś jest w pokoju"
      message="Pingu wykrył ruch w Trybie poza domem. Czy to Ty?"
      buttons={[
        { text: "To nie ja", role: "destructive", handler: () => answer("not_me") },
        { text: "To ja", role: "confirm", handler: () => answer("me") },
      ]}
    />
  );
}

function Tabs() {
  return (
    <IonTabs>
      <IonRouterOutlet>
        <Route exact path="/live" component={LivePage} />
        <Route exact path="/history" component={HistoryPage} />
        <Route exact path="/plans" component={PlansPage} />
        <Route exact path="/plans/:id" component={PlanEditorPage} />
        <Route exact path="/plans/:id/calibrate" component={CalibrationPage} />
        <Route exact path="/settings" component={SettingsPage} />
        <Route exact path="/">
          <Redirect to="/live" />
        </Route>
      </IonRouterOutlet>
      <IonTabBar slot="bottom">
        <IonTabButton tab="live" href="/live">
          <IonIcon icon={radioOutline} />
          <IonLabel>Na żywo</IonLabel>
        </IonTabButton>
        <IonTabButton tab="history" href="/history">
          <IonIcon icon={timeOutline} />
          <IonLabel>Historia</IonLabel>
        </IonTabButton>
        <IonTabButton tab="plans" href="/plans">
          <IonIcon icon={gridOutline} />
          <IonLabel>Plany</IonLabel>
        </IonTabButton>
        <IonTabButton tab="settings" href="/settings">
          <IonIcon icon={settingsOutline} />
          <IonLabel>Ustawienia</IonLabel>
        </IonTabButton>
      </IonTabBar>
    </IonTabs>
  );
}

/** Komunikat o pobranej aktualizacji interfejsu (działa też na ekranie logowania). */
function UpdateToast() {
  const [pending, setPending] = useState<PendingUpdate | null>(null);
  useEffect(() => {
    initUpdater(setPending);
  }, []);
  return (
    <IonToast
      isOpen={!!pending}
      onDidDismiss={() => setPending(null)}
      message={pending ? `Pobrano wersję ${pending.version}. Włączy się po ponownym otwarciu aplikacji.` : ""}
      position="top"
      buttons={[
        { text: "Teraz", handler: () => { if (pending) applyNow(pending); } },
        { text: "Później", role: "cancel" },
      ]}
    />
  );
}

export default function App() {
  return (
    <>
      <AppContent />
      <UpdateToast />
    </>
  );
}

function AppContent() {
  const [code, setCode] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearAccessCode();
      setAccessCode(null);
      setCode(null);
    });
    loadAccessCode().then((c) => {
      setAccessCode(c);
      setCode(c);
    });
  }, []);

  if (configMissing) {
    return (
      <IonApp>
        <IonContent className="ion-padding">
          <h2>Brak konfiguracji</h2>
          <p>Ustaw VITE_SUPABASE_URL i VITE_SUPABASE_PUBLISHABLE_KEY (plik app/.env.local albo zmienne w GitHub Actions).</p>
        </IonContent>
      </IonApp>
    );
  }

  if (code === undefined) {
    return (
      <IonApp>
        <IonContent className="ion-padding ion-text-center">
          <IonSpinner />
        </IonContent>
      </IonApp>
    );
  }

  if (!code) {
    return (
      <IonApp>
        <AccessPage
          onDone={(c) => {
            setAccessCode(c);
            setCode(c);
          }}
        />
      </IonApp>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <IonApp>
        <IonReactRouter basename={basename}>
          <Tabs />
        </IonReactRouter>
        <AlertHost />
      </IonApp>
    </QueryClientProvider>
  );
}
