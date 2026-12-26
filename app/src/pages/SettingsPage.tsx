import { IonContent, IonPage, useIonAlert, useIonToast } from "@ionic/react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Icon, Switch } from "../components/Ui";
import { api } from "../lib/api";
import { APP_VERSION } from "../lib/config";
import { formatAgo } from "../lib/hooks";
import { enablePush, pushSupported } from "../lib/push";
import { clearAccessCode, getFlag, setFlag } from "../lib/storage";
import { getThemeMode, setThemeMode, type ThemeMode } from "../lib/theme";
import { checkNow, getUpdateStatus, onUpdateStatus, type UpdateStatus } from "../lib/updater";

const mb = (b: number) => `${(b / 1024 / 1024).toFixed(0)} MB`;
const DB_LIMIT = 500 * 1024 * 1024;
const CALLS_LIMIT = 500_000; // darmowy plan Supabase: wywołań Edge Functions na miesiąc
const num = (n: number) => n.toLocaleString("pl-PL");
const FN_LABEL: Record<string, string> = { device: "radar", app: "aplikacja", "cron-check": "cron" };
const THEMES: { key: ThemeMode; label: string }[] = [
  { key: "system", label: "Jak system" },
  { key: "light", label: "Jasny" },
  { key: "dark", label: "Ciemny" },
];

export default function SettingsPage() {
  const [presentAlert] = useIonAlert();
  const [toast] = useIonToast();
  const [pushOn, setPushOn] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(getThemeMode);
  const [upd, setUpd] = useState<UpdateStatus | null>(getUpdateStatus);
  useEffect(() => onUpdateStatus(setUpd) as () => void, []);
  const diag = useQuery({ queryKey: ["diagnostics"], queryFn: api.diagnostics, refetchInterval: 30_000 });
  const alerts = useQuery({ queryKey: ["alerts"], queryFn: () => api.alerts() });

  useEffect(() => {
    getFlag("push").then(setPushOn);
  }, []);

  const togglePush = async (on: boolean) => {
    if (!on) {
      toast({ message: "Wyłączysz je w ustawieniach Androida: Aplikacje › Pingu › Powiadomienia", duration: 3500, position: "top" });
      return;
    }
    try {
      const ok = await enablePush();
      await setFlag("push", ok);
      setPushOn(ok);
      toast({ message: ok ? "Powiadomienia włączone" : "Brak zgody: włącz powiadomienia dla Pingu w ustawieniach Androida", duration: 3000, position: "top" });
    } catch (e) {
      toast({ message: `Błąd: ${(e as Error).message}`, duration: 3000, color: "danger", position: "top" });
    }
  };

  const pickTheme = (m: ThemeMode) => {
    setTheme(m);
    setThemeMode(m);
  };

  const logout = () =>
    presentAlert({
      header: "Zapomnieć kod dostępu?",
      message: "Na tym urządzeniu trzeba będzie wpisać go ponownie.",
      buttons: [
        "Anuluj",
        { text: "Zapomnij", role: "destructive", handler: async () => { await clearAccessCode(); window.location.reload(); } },
      ],
    });

  const r = diag.data?.radar;
  const st = diag.data?.stats;
  const used = st ? Math.min(1, st.db_bytes / DB_LIMIT) : 0;
  const calls = st?.calls_month;
  const callsUsed = calls != null ? Math.min(1, calls / CALLS_LIMIT) : 0;
  const byFn = Object.entries(st?.calls_by_fn ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <IonPage>
      <IonContent>
        <div className="p-page">
          <header className="p-head"><h1 className="p-title">Ustawienia</h1></header>

          <section className="p-card p-row">
            <span className="p-badge-icon" style={{ width: 44, height: 44, borderRadius: 16, background: "var(--p-primary-soft)", color: "var(--p-primary)" }}><Icon name="bell" size={22} /></span>
            <div className="p-grow">
              <h3>Powiadomienia</h3>
              <div className="p-muted">
                {!pushSupported() ? "Działają tylko w aplikacji na Androida" : pushOn ? "Włączone na tym telefonie" : "Wyłączone: Pingu Cię nie zapinguje"}
              </div>
            </div>
            {pushSupported() && <Switch checked={pushOn} label="Powiadomienia" onChange={togglePush} />}
          </section>

          <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="p-row">
              <span className="p-badge-icon" style={{ width: 44, height: 44, borderRadius: 16, background: "var(--p-primary-soft)", color: "var(--p-primary)" }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>
              </span>
              <div className="p-grow"><h3>Wygląd</h3><div className="p-muted">Tryb ciemny w tym samym stylu</div></div>
            </div>
            <div className="p-seg">
              {THEMES.map((t) => <button key={t.key} aria-pressed={theme === t.key} onClick={() => pickTheme(t.key)}>{t.label}</button>)}
            </div>
          </section>

          <h2 style={{ margin: "6px 4px 0", fontSize: 17, fontWeight: 800 }}>Radar</h2>
          <div className="p-grid2">
            <div className="p-tile">
              <div className="p-k">Ostatni sygnał</div>
              <div className="p-v p-row" style={{ gap: 6 }}><span className="p-dot" style={{ background: r?.online ? "#16a34a" : "#dc2626" }} />{r ? formatAgo(r.last_seen_at) : "…"}</div>
            </div>
            <div className="p-tile">
              <div className="p-k">Wi-Fi</div>
              <div className="p-v">{r?.rssi_dbm != null ? `${r.rssi_dbm} dBm` : "?"}</div>
            </div>
            <div className="p-tile">
              <div className="p-k">Firmware</div>
              <div className="p-v">{r?.firmware ?? "?"}</div>
            </div>
            <div className="p-tile">
              <div className="p-k">Od restartu</div>
              <div className="p-v">{r?.uptime_s != null ? (r.uptime_s >= 5400 ? `${Math.round(r.uptime_s / 3600)} h` : `${Math.round(r.uptime_s / 60)} min`) : "?"}</div>
            </div>
          </div>

          <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="p-row" style={{ justifyContent: "space-between" }}>
              <h3>Baza danych</h3>
              <span className="p-muted">{st ? `${mb(st.db_bytes)} z 500 MB` : "…"}</span>
            </div>
            <div className="p-progress"><span style={{ width: `${Math.max(2, used * 100)}%`, background: used > 0.8 ? "#dc2626" : undefined }} /></div>
            <div className="p-muted" style={{ fontSize: 13 }}>
              {st ? `Historia ruchu ${mb(st.history_bytes)} · ${st.recordings} nagrań · ${st.batches} paczek · trzymamy 60 dni` : ""}
            </div>
            <div className="p-row" style={{ justifyContent: "space-between", marginTop: 6 }}>
              <h3>Wywołania funkcji</h3>
              <span className="p-muted">{calls != null ? `${num(calls)} z 500 tys.` : st ? "brak licznika" : "…"}</span>
            </div>
            <div className="p-progress"><span style={{ width: `${Math.max(2, callsUsed * 100)}%`, background: callsUsed > 0.8 ? "#dc2626" : "var(--p-sky)" }} /></div>
            <div className="p-muted" style={{ fontSize: 13 }}>
              {calls != null
                ? `W tym miesiącu · dziś ${num(st?.calls_today ?? 0)}${byFn.length ? " · " + byFn.map(([fn, n]) => `${FN_LABEL[fn] ?? fn} ${num(n)}`).join(" · ") : ""}`
                : st ? "Wgraj nową migrację i funkcje, żeby zacząć liczyć" : ""}
            </div>
          </section>

          <h2 style={{ margin: "6px 4px 0", fontSize: 17, fontWeight: 800 }}>Ostatnie alerty</h2>
          <div className="p-list">
            {alerts.data?.length === 0 && <div className="p-card p-muted">Spokój, żadnych alertów.</div>}
            {alerts.data?.slice(0, 6).map((a) => {
              const presence = a.kind === "presence";
              return (
                <div key={a.id} className="p-list-item" style={{ cursor: "default" }}>
                  <span className="p-badge-icon" style={{ width: 38, height: 38, borderRadius: 14, background: presence ? "var(--p-warm-bg)" : "var(--p-danger-bg)", color: presence ? "var(--p-warm)" : "var(--p-danger-btn)" }}>
                    <Icon name={presence ? "alert" : "power"} size={18} />
                  </span>
                  <div className="p-grow">
                    <div style={{ fontWeight: 800 }}>{presence ? "Ktoś był w pokoju" : "Radar padł"}</div>
                    <div className="p-muted" style={{ fontSize: 13 }}>
                      {new Date(a.created_at).toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                      {a.answer ? ` · ${a.answer === "me" ? "to Ty" : "to nie Ty"}` : presence ? " · bez odpowiedzi" : ""}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <section className="p-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="p-row">
              <div className="p-grow">
                <h3>Pingu {APP_VERSION}</h3>
                <div className="p-muted" style={{ color: upd?.error ? "var(--p-danger-sub)" : undefined }}>
                  {upd ? `Aktualizacja: ${upd.text} · ${new Date(upd.at).toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" })}` : "Aktualizuje się sam w tle"}
                </div>
              </div>
            </div>
            <div className="p-grid2">
              <button className="p-btn p-btn--sm p-btn--soft" onClick={() => checkNow()}>Sprawdź aktualizację</button>
              <button className="p-btn p-btn--sm p-btn--danger-soft" onClick={logout}>Zapomnij kod</button>
            </div>
          </section>
        </div>
      </IonContent>
    </IonPage>
  );
}
