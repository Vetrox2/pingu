import {
  IonApp,
  IonContent,
  IonIcon,
  IonLabel,
  IonModal,
  IonRouterOutlet,
  IonSpinner,
  IonTabBar,
  IonTabButton,
  IonTabs,
  IonToast,
  setupIonicReact,
} from "@ionic/react";
import { IonReactRouter } from "@ionic/react-router";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Mascot, MiniPlan } from "./components/Ui";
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

/** Arkusz po stuknięciu w powiadomienie „Ktoś jest w pokoju”: gdzie i od kiedy, plus „To ja / To nie ja”. */
function AlertHost() {
  const [alert, setAlert] = useState<{ id: number; kind: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    // słuchacze najpierw (stuknięcie w powiadomienie przy zimnym starcie), potem zgoda i rejestracja:
    // przy pierwszym uruchomieniu Android pokaże pytanie, później tylko odświeża token FCM
    initPushListeners((a) => setAlert(a))
      .then(() => enablePush())
      .then((ok) => setFlag("push", ok))
      .catch((e) => console.error("push:", e));
  }, []);
  const open = !!alert && alert.kind === "presence";
  const session = useQuery({ queryKey: ["session"], queryFn: api.session, enabled: open });
  const pending = session.data?.pending_alert?.id === alert?.id ? session.data?.pending_alert : null;
  const plan = useQuery({
    queryKey: ["plan", pending?.plan_id],
    queryFn: () => api.plan(pending!.plan_id!),
    enabled: open && !!pending?.plan_id,
  });
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [open]);

  const answer = (a: "me" | "not_me") => {
    if (!alert) return;
    const id = alert.id;
    setAlert(null);
    api.answerAlert(id, a).then(() => queryClient.invalidateQueries({ queryKey: ["session"] }));
  };
  const since = pending?.recording_started_at ?? pending?.created_at;
  const secs = since ? Math.max(0, Math.round((now - Date.parse(since)) / 1000)) : null;
  const marker = pending?.plan_x_cm != null && pending.plan_y_cm != null ? { x: pending.plan_x_cm, y: pending.plan_y_cm } : null;

  return (
    <IonModal isOpen={open} onDidDismiss={() => setAlert(null)} className="p-sheet">
      <div className="p-sheet-body">
        <div className="p-row">
          <Mascot mood="alarm" size={48} bg="#fdba74" />
          <div className="p-grow">
            <div style={{ fontSize: 20, fontWeight: 800 }}>Ktoś jest w pokoju</div>
            <div className="p-muted">Tryb poza domem · Pingu wykrył ruch</div>
          </div>
        </div>
        <div className="p-row" style={{ gap: 14, alignItems: "stretch" }}>
          {plan.data ? <MiniPlan layout={plan.data.layout} size={120} marker={marker} /> : <div style={{ width: 120, height: 120, borderRadius: 16, background: "var(--p-plan-bg)" }} />}
          <div className="p-grow" style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: 4 }}>
            <div className="p-k" style={{ fontSize: 12, fontWeight: 700, color: "var(--p-muted)" }}>{plan.data?.name ?? "Pokój"}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "var(--p-warm)" }}>
              {secs === null ? "teraz" : secs < 90 ? `tu, od ${secs} s` : `tu, od ${Math.round(secs / 60)} min`}
            </div>
            <div className="p-muted" style={{ fontSize: 13 }}>Pomarańczowa kropka to miejsce wykrycia</div>
          </div>
        </div>
        <div className="p-grid2">
          <button className="p-btn p-btn--warm" onClick={() => answer("me")}>To ja</button>
          <button className="p-btn p-btn--warm-ghost" onClick={() => answer("not_me")}>To nie ja</button>
        </div>
        <div className="p-muted" style={{ fontSize: 12, textAlign: "center" }}>„To ja” wyłącza Tryb poza domem</div>
      </div>
    </IonModal>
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

  // jeden <IonApp> na całe życie aplikacji: Ionic portaluje modale do pierwszego znalezionego ion-app,
  // więc podmiana IonApp (ładowanie -> kod -> zakładki) zostawiała arkusz alertu w odpiętym węźle
  let body: React.ReactNode;
  if (configMissing) {
    body = (
      <IonContent className="ion-padding">
        <h2>Brak konfiguracji</h2>
        <p>Ustaw VITE_SUPABASE_URL i VITE_SUPABASE_PUBLISHABLE_KEY (plik app/.env.local albo zmienne w GitHub Actions).</p>
      </IonContent>
    );
  } else if (code === undefined) {
    body = (
      <IonContent className="ion-padding ion-text-center">
        <IonSpinner />
      </IonContent>
    );
  } else if (!code) {
    body = (
      <AccessPage
        onDone={(c) => {
          setAccessCode(c);
          setCode(c);
        }}
      />
    );
  } else {
    body = (
      <>
        <IonReactRouter basename={basename}>
          <Tabs />
        </IonReactRouter>
        <AlertHost />
      </>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <IonApp>{body}</IonApp>
    </QueryClientProvider>
  );
}
