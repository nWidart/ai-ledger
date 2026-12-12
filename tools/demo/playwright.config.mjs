import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "*.spec.mjs",
  fullyParallel: true,
  workers: 4,
  use: {
    launchOptions: { executablePath: process.env.CHROMIUM },
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
    actionTimeout: 15_000,
  },
  webServer: {
    command: "uv run browser_server.py",
    // Playwright exports the capture to its baseURL fixture after the demo starts listening.
    wait: { stdout: /serving (?<PLAYWRIGHT_TEST_BASE_URL>http:\/\/127\.0\.0\.1:\d+)\// },
    gracefulShutdown: { signal: "SIGINT", timeout: 5000 },
  },
});
