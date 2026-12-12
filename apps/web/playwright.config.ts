import { defineConfig } from "@playwright/test";

const PORT = 4173;

/**
 * Smoke test against the static export (out/) served with the generated security headers.
 * Uses the system Google Chrome (`channel: "chrome"`, preinstalled on GitHub ubuntu runners), so no
 * browser download is needed. Override with PLAYWRIGHT_CHROME_CHANNEL / PLAYWRIGHT_CHROME_PATH.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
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
