/**
 * Performance gate (HP-035 P6, ADR-0010 §3.1-§3.2): the gate condition from perf-budget.json
 * (390×844 · DPR 1.75 · slow4g · cold cache, median of 5) against the budget, plus the
 * FONT-LOADING A1/A2 font request rules at 390 and 1440. Runs in its own Playwright project
 * (`pnpm test:perf`) after the functional e2e, alone, so CPU contention does not skew timings.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { judge, judgeFonts, loadBudget, summarize } from "../perf/budget.ts";
import { gateReport, runnerInfo } from "../perf/report.ts";
import { measureOnce } from "../perf/measure.ts";

const config = loadBudget();
/** CI artifact (apps/web/test-results/ is uploaded by the web-e2e job): per-run values + runner, pass or fail. */
const REPORT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "test-results",
  "perf-gate.json",
);

test.describe.configure({ mode: "serial" });

test(`gate: ${config.gate.network.name} · ${config.gate.viewport.width} · DPR ${config.gate.deviceScaleFactor} · median of ${config.gate.runs}`, async ({
  browser,
  baseURL,
}, info) => {
  test.setTimeout(config.gate.runs * 60_000);
  const runs = [];
  for (let i = 0; i < config.gate.runs; i++)
    runs.push(await measureOnce(browser, baseURL!, config.gate));
  const summary = summarize(runs);
  const violations = judge(summary, config.budget);
  const report = gateReport(runnerInfo(browser.version()), config, summary, runs, violations);
  const body = JSON.stringify(report, null, 2);
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, `${body}\n`);
  await info.attach("perf-gate.json", { body, contentType: "application/json" });
  console.log(`[perf] ${JSON.stringify({ ...summary, runner: report.runner })}`);
  // No automatic re-run (Architect, HP-035 review): one gate run decides.
  expect(violations, JSON.stringify(summary)).toEqual([]);
  for (const r of runs) expect(judgeFonts(r.fonts, config.fonts)).toEqual([]);
});

for (const width of [390, 1440]) {
  test(`fonts A1/A2 at ${width}: ≤ ${config.fonts.maxFiles} site subset files, no safety-net requests`, async ({
    browser,
    baseURL,
  }) => {
    const r = await measureOnce(browser, baseURL!, {
      ...config.gate,
      viewport: { width, height: width === 390 ? 844 : 900 },
      deviceScaleFactor: width === 390 ? config.gate.deviceScaleFactor : 1,
      mobile: width === 390,
      network: null,
      settleMs: 1000,
    });
    expect(judgeFonts(r.fonts, config.fonts), JSON.stringify(r.fonts)).toEqual([]);
    expect(r.fonts.length).toBeGreaterThan(0);
  });
}
