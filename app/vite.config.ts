import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// mode "pages" = build na GitHub Pages pod https://vetrox2.github.io/pingu/
export default defineConfig(({ mode }) => ({
  base: mode === "pages" ? "/pingu/" : "/",
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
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
