import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests against a running stack (web + API + worker).
 * Start the servers first (see docs/DEVELOPMENT.md); CI does this automatically.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 30_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
  },
});
