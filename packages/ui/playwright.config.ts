import { defineConfig } from "@playwright/test";

const PORT = 4175;

/**
 * Component gallery e2e (GALLERY.md §5–§6). Serves dist/gallery with the strict CSP header.
 * Browser selection mirrors apps/web: PLAYWRIGHT_CHROME_PATH, else PLAYWRIGHT_CHROME_CHANNEL,
 * else the system Chrome. Screenshots go to test-results/ (CI artifact, never committed).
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
    command: "node scripts/serve-gallery.ts",
    url: `http://127.0.0.1:${PORT}/instrument-light.html`,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
