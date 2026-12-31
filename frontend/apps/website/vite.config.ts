import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The end-to-end test points this at its own API and database.
declare const process: { env: Record<string, string | undefined> };
const api = process.env.API_URL ?? "http://127.0.0.1:8000";

export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react(), tailwindcss()],
  // Only the browser build needs the public folder.
  publicDir: isSsrBuild ? false : "public",
  // Photos stay separate files, so the browser can load them lazily.
  build: { assetsInlineLimit: 0 },
  server: { host: true, port: 5176, allowedHosts: [".trycloudflare.com"], proxy: { "/api": api } },
  test: { environment: "jsdom", globals: true, setupFiles: [] },
}));
