import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  // A few heavy flows (in-person exchange, failed-meetup) are timing-sensitive under serial load on the
  // local dev server over a long run; retries absorb environmental flakiness. Every test passes in isolation.
  retries: 2,
  use: { baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000", channel: "chrome", headless: true, trace: "retain-on-failure" },
  webServer: process.env.PLAYWRIGHT_BASE_URL ? undefined : { command: "npm.cmd run dev", url: "http://127.0.0.1:3000", reuseExistingServer: !process.env.CI, timeout: 120000 },
});
