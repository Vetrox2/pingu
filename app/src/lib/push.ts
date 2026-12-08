// Powiadomienia push (tylko w aplikacji Android). Wymaga google-services.json w android/app.
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { api } from "./api";

export const pushSupported = () => Capacitor.isNativePlatform();

type AlertTapHandler = (alert: { id: number; kind: string }) => void;
let tapHandler: AlertTapHandler | null = null;
let listenersReady = false;

/** Rejestruje słuchacze raz przy starcie aplikacji (żeby zadziałało też stuknięcie przy zimnym starcie). */
export async function initPushListeners(onTap: AlertTapHandler) {
  tapHandler = onTap;
  if (!pushSupported() || listenersReady) return;
  listenersReady = true;
  await PushNotifications.addListener("registration", (t) => {
    api.pushToken(t.value).catch((e) => console.error("push-token", e));
  });
  await PushNotifications.addListener("registrationError", (e) => console.error("FCM", e));
  await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
    const data = action.notification.data ?? {};
    if (data.alert_id) tapHandler?.({ id: Number(data.alert_id), kind: String(data.kind ?? "") });
  });
}

/** Prosi o zgodę i rejestruje urządzenie w FCM. Zwraca false, gdy użytkownik odmówił. */
export async function enablePush(): Promise<boolean> {
  if (!pushSupported()) return false;
  let perm = await PushNotifications.checkPermissions();
  if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
    perm = await PushNotifications.requestPermissions();
  }
  if (perm.receive !== "granted") return false;
  await PushNotifications.createChannel({
    id: "pingu-alerts",
    name: "Alerty Pingu",
    description: "Wykrycie obecności i awarie radaru",
    importance: 5,
    visibility: 1,
    vibration: true,
  });
  await PushNotifications.register();
  return true;
}
