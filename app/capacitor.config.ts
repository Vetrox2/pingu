import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.github.vetrox2.pingu",
  appName: "Pingu",
  webDir: "dist",
  plugins: {
    PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
    // aktualizacje interfejsu z GitHub Releases sterowane z src/lib/updater.ts
    CapacitorUpdater: { autoUpdate: false },
  },
};

export default config;
