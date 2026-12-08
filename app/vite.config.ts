import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// mode "pages" = build na GitHub Pages pod https://vetrox2.github.io/pingu/
export default defineConfig(({ mode }) => ({
  base: mode === "pages" ? "/pingu/" : "/",
  plugins: [react()],
  resolve: {
    alias: {
      // wspólna geometria z Edge Functions (jedno źródło prawdy)
      "@shared": fileURLToPath(new URL("../supabase/functions/_shared", import.meta.url)),
    },
  },
  server: { fs: { allow: [".."] } },
  build: { chunkSizeWarningLimit: 2500 },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
}));
