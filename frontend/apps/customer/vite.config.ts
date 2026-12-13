import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Photos shared by both apps (frontend/public); credits are in CREDITS.md.
  publicDir: "../../public",
  server: { host: true, port: 5173, proxy: { "/api": "http://127.0.0.1:8000", "/storage": "http://127.0.0.1:8000" } },
  test: { environment: "jsdom", globals: true, setupFiles: [] },
});
