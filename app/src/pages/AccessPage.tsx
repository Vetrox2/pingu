import { IonButton, IonContent, IonInput, IonItem, IonNote, IonPage, IonSpinner } from "@ionic/react";
import { useState } from "react";
import { api, ApiError } from "../lib/api";
import { saveAccessCode } from "../lib/storage";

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
      setError(err instanceof ApiError && err.status === 401 ? "Zły kod dostępu" : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <IonPage>
      <IonContent className="ion-padding">
        <div className="pingu-hero">🐧</div>
        <h1 className="ion-text-center">Pingu</h1>
        <p className="ion-text-center muted">Pingu cię pinguje, gdy ktoś włamuje się do twojego pokoju.</p>
        {/* formularz z polem hasła: przeglądarka zaproponuje zapamiętanie kodu w menedżerze haseł */}
        <form onSubmit={submit} autoComplete="on">
          <input type="text" name="username" value="pingu" autoComplete="username" readOnly hidden />
          <IonItem>
            <IonInput
              type="password"
              name="password"
              autocomplete="current-password"
              label="Kod dostępu"
              labelPlacement="floating"
              value={code}
              onIonInput={(e) => setCode(String(e.detail.value ?? ""))}
            />
          </IonItem>
          {error && <IonNote color="danger">{error}</IonNote>}
          <IonButton expand="block" type="submit" className="ion-margin-top" disabled={busy || !code.trim()}>
            {busy ? <IonSpinner name="dots" /> : "Wejdź"}
          </IonButton>
        </form>
        <p className="muted ion-text-center">Kod wpisujesz raz, aplikacja go zapamięta.</p>
      </IonContent>
    </IonPage>
  );
}
