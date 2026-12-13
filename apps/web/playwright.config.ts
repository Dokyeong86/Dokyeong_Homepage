import { defineConfig } from "@playwright/test";

const PORT = 4173;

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
    {
      name: "chrome",
      use: process.env.PLAYWRIGHT_CHROME_PATH
        ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } }
        : { channel: process.env.PLAYWRIGHT_CHROME_CHANNEL ?? "chrome" },
    },
  ],
  webServer: {
    command: "node scripts/serve-static.ts",
    url: `http://127.0.0.1:${PORT}/`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
