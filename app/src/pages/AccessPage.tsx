import { IonContent, IonPage, IonSpinner } from "@ionic/react";
import { useState } from "react";
import { Icon } from "../components/Ui";
import { api, ApiError } from "../lib/api";
import { saveAccessCode } from "../lib/storage";

function HeroPenguin() {
  return (
    <svg width="120" height="120" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="60" fill="#38bdf8" />
      <path d="M78 22 a20 20 0 0 1 20 20" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" opacity="0.9" />
      <path d="M78 10 a32 32 0 0 1 32 32" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" opacity="0.5" />
      <ellipse cx="60" cy="68" rx="28" ry="34" fill="#0f2a3d" />
      <ellipse cx="60" cy="75" rx="19" ry="24" fill="#fff" />
      <circle cx="52" cy="55" r="4" fill="#0f2a3d" />
      <circle cx="68" cy="55" r="4" fill="#0f2a3d" />
      <path d="M54 63 Q60 59 66 63 Q60 70 54 63 Z" fill="#f59e0b" />
      <ellipse cx="50" cy="102" rx="9" ry="4" fill="#f59e0b" />
      <ellipse cx="70" cy="102" rx="9" ry="4" fill="#f59e0b" />
    </svg>
  );
}

export default function AccessPage({ onDone }: { onDone: (code: string) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const c = code.trim();
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      await api.checkCode(c);
      await saveAccessCode(c);
      onDone(c);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "Zły kod dostępu. Spróbuj jeszcze raz." : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <IonPage>
      <IonContent>
        <div className="p-page" style={{ padding: "0 24px", maxWidth: 440, margin: "0 auto" }}>
          <div className="pingu-hero"><HeroPenguin /></div>
          <div style={{ textAlign: "center" }}>
            <h1 style={{ margin: "14px 0 6px", fontSize: 34, fontWeight: 800 }}>Pingu</h1>
            <p style={{ margin: 0, fontSize: 16, color: "var(--p-muted)", lineHeight: 1.45 }}>
              Pingu cię pinguje, gdy ktoś włamuje się do twojego pokoju.
            </p>
          </div>
          {/* formularz z polem hasła: przeglądarka zaproponuje zapamiętanie kodu w menedżerze haseł */}
          <form onSubmit={submit} autoComplete="on" style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 36 }}>
            <input type="text" name="username" value="pingu" autoComplete="username" readOnly hidden />
            <label htmlFor="kod" style={{ fontSize: 14, fontWeight: 700 }}>Kod dostępu</label>
            <input
              id="kod"
              className="p-field"
              type="password"
              name="password"
              autoComplete="current-password"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            {error && (
              <div className="p-card p-card--danger p-row" style={{ padding: "10px 14px", fontSize: 14, fontWeight: 700 }}>
                <Icon name="alert" size={18} />
                {error}
              </div>
            )}
            <button className="p-btn p-btn--block" type="submit" disabled={busy || !code.trim()} style={{ height: 56 }}>
              {busy ? <IonSpinner name="dots" /> : "Wejdź"}
            </button>
          </form>
          <p className="p-muted" style={{ marginTop: "auto", textAlign: "center", paddingBottom: 24 }}>
            Kod wpisujesz raz, aplikacja go zapamięta.
          </p>
        </div>
      </IonContent>
    </IonPage>
  );
}
