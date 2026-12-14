import { defineConfig } from "@playwright/test";

const PORT = 4173;

const browser = process.env.PLAYWRIGHT_CHROME_PATH
  ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } }
  : { channel: process.env.PLAYWRIGHT_CHROME_CHANNEL ?? "chrome" };

/**
 * Smoke test against the static export (out/) served with the generated security headers.
 * Default browser: the system Google Chrome (`channel: "chrome"`). Override with
 * PLAYWRIGHT_CHROME_CHANNEL / PLAYWRIGHT_CHROME_PATH:
 * - GitLab CI (`e2e:web`): PLAYWRIGHT_CHROME_CHANNEL=chromium — the Chromium that
 *   `playwright install --with-deps chromium` puts in PLAYWRIGHT_BROWSERS_PATH (HP-020 C-13).
 * - Dev Container: PLAYWRIGHT_CHROME_PATH=/usr/bin/chromium (docs/dev/PC-SETUP.md).
 * CI writes a JUnit report (test-results/junit.xml) for the GitLab MR test widget.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI
    ? [["list"], ["junit", { outputFile: "test-results/junit.xml" }]]
    : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "off",
  },
  projects: [
    { name: "chrome", use: browser, testIgnore: /perf\.spec\.ts$/ },
    // HP-035 P6: performance gate, run on its own (`pnpm test:perf`) so that parallel functional
    // tests do not compete for CPU while timings are taken (ADR-0010 §3.2).
    { name: "perf", use: browser, testMatch: /perf\.spec\.ts$/, fullyParallel: false },
  ],
  webServer: {
    command: "node scripts/serve-static.ts",
    url: `http://127.0.0.1:${PORT}/`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
