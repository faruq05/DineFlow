import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The end-to-end test points this at its own API and database.
declare const process: { env: Record<string, string | undefined> };
const api = process.env.API_URL ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Photos shared by both apps (frontend/public); credits are in CREDITS.md.
  publicDir: "../../public",
  server: { host: true, port: 5173, allowedHosts: [".trycloudflare.com"], proxy: { "/api": api, "/storage": api } },
  test: { environment: "jsdom", globals: true, setupFiles: [] },
});
