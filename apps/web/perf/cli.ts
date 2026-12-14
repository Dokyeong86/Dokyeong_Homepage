/**
 * `pnpm --filter @dokyeong/web perf:matrix [--runs N] [--only <regex>]` — the full measurement
 * matrix of PERF-HP-108 (local/manual; the CI gate runs only the gate condition, ADR-0010 §3.2).
 * Serves out/ with scripts/serve-static.ts (gzip, generated _headers) on a free port and prints a
 * JSON summary per condition. Needs a build in out/ and Chromium (PLAYWRIGHT_CHROME_PATH or the
 * Playwright-managed one).
 */
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { type Condition, judge, loadBudget, summarize } from "./budget.ts";
import { measureOnce } from "./measure.ts";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");

export function matrix(gate: Condition): [string, Condition][] {
  const desktop = { width: 1440, height: 900 };
  const fast = {
    name: "desktop",
    latencyMs: 40,
    downloadKbps: 10240,
    uploadKbps: 10240,
    cpuSlowdown: 1,
  };
  return [
    ["mobile-390-dpr1.75 (gate)", gate],
    ["mobile-390-dpr3", { ...gate, deviceScaleFactor: 3 }],
    ["desktop-1440-dpr1", { ...gate, viewport: desktop, deviceScaleFactor: 1, mobile: false }],
    ["desktop-1440-dpr2", { ...gate, viewport: desktop, deviceScaleFactor: 2, mobile: false }],
    [
      "desktop-1440-dpr1-desktopnet",
      { ...gate, viewport: desktop, deviceScaleFactor: 1, mobile: false, network: fast },
    ],
  ];
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close(() => (typeof a === "object" && a ? resolve(a.port) : reject(new Error("no port"))));
    });
  });
}

async function main(argv: string[]): Promise<number> {
  const config = loadBudget();
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const runs = Number(arg("--runs") ?? config.gate.runs);
  const only = arg("--only");
  const port = await freePort();
  const server = spawn(process.execPath, [join(APP, "scripts", "serve-static.ts")], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise<void>((resolve) => server.stdout?.once("data", () => resolve()));
  const executablePath = process.env.PLAYWRIGHT_CHROME_PATH;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  const out: Record<string, unknown> = {};
  try {
    for (const [name, cond] of matrix(config.gate)) {
      if (only && !new RegExp(only).test(name)) continue;
      const results = [];
      for (let i = 0; i < runs; i++)
        results.push(await measureOnce(browser, `http://127.0.0.1:${port}`, cond));
      const summary = summarize(results);
      out[name] = {
        ...summary,
        violations: judge(summary, config.budget),
        requests: results[0]?.requests,
      };
      console.error(`[perf] ${name} ${JSON.stringify(out[name])}`);
    }
  } finally {
    await browser.close();
    server.kill();
  }
  console.log(JSON.stringify(out, null, 2));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
  main(process.argv.slice(2)).then((c) => process.exit(c));
