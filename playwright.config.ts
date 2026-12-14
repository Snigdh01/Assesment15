import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e/specs",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.CI
    ? undefined
    : [
        {
          command: "npm --prefix apps/api run dev",
          url: "http://localhost:4000/health",
          reuseExistingServer: true,
          timeout: 120_000,
          env: { DATABASE_PATH: "./e2e.db" }
        },
        {
          command: "python -m uvicorn main:app --app-dir services/planning-analytics --port 8001",
          url: "http://localhost:8001/health",
          reuseExistingServer: true,
          timeout: 120_000
        },
        {
          command: "npm --prefix apps/web run dev",
          url: "http://localhost:3000",
          reuseExistingServer: true,
          timeout: 180_000
        }
      ]
});
