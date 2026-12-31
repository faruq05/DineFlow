/**
 * End-to-end test. It needs an API on E2E_API_URL with its own database:
 *   docker compose -f docker/compose.yml --profile e2e up -d api-e2e
 *   cd frontend && pnpm e2e
 * The four apps are started here, on their own ports, pointed at that API.
 */
import { defineConfig } from "@playwright/test";

const api = process.env.E2E_API_URL ?? "http://127.0.0.1:8010";
const app = (name: string, port: number) => ({
  command: `pnpm --filter @dineflow/${name} exec vite --port ${port} --strictPort --bypass-lock`,
  url: `http://localhost:${port}`,
  env: { API_URL: api },
  reuseExistingServer: false,
});

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e-results",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    // CI installs Chromium; on a developer PC the installed Edge or Chrome is used.
    channel: process.env.CI ? undefined : (process.env.E2E_BROWSER ?? "msedge"),
    trace: "retain-on-failure",
  },
  webServer: [app("customer", 5273), app("dashboard", 5274), app("platform", 5275), app("website", 5276)],
  metadata: { api },
});
