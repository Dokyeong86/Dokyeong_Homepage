import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BUDGET_FILE,
  type RunResult,
  judge,
  judgeFonts,
  loadBudget,
  median,
  parseBudget,
  splitCls,
  summarize,
} from "../perf/budget.ts";
import { matrix } from "../perf/cli.ts";
import { kbpsToBytes } from "../perf/measure.ts";
import { gateReport, runnerInfo } from "../perf/report.ts";
import { checkAssetSizes, checkFirstScreenHead } from "../perf/static-checks.ts";

const config = loadBudget();
const raw = () => JSON.parse(readFileSync(BUDGET_FILE, "utf8"));

test("perf-budget.json holds the ADR-0010 §3.1 rev. 1 gate and budget", () => {
  assert.equal(config.gate.path, "/");
  assert.deepEqual(config.gate.viewport, { width: 390, height: 844 });
  assert.equal(config.gate.deviceScaleFactor, 1.75);
  assert.equal(config.gate.runs, 5);
  assert.deepEqual(
    { ...config.gate.network },
    { name: "slow4g", latencyMs: 562.5, downloadKbps: 1474.56, uploadKbps: 675, cpuSlowdown: 4 },
  );
  assert.deepEqual(config.budget, {
    lcpMs: 2500,
    cls: 0.1,
    fontKiB: 150,
    fontFiles: 6,
    jsKiB: 150,
  });
  assert.equal(config.assets.keyartMaxWidth, 1920);
  assert.equal(config.fonts.maxFiles, 4);
  // DevTools "Slow 4G" preset in bytes/s.
  assert.equal(kbpsToBytes(1474.56), 188743.68);
});

test("parseBudget rejects a missing number, an even run count and a bad path", () => {
  const noLcp = raw();
  delete noLcp.budget.lcpMs;
  assert.throws(() => parseBudget(noLcp), /budget\.lcpMs/);
  const even = raw();
  even.gate.runs = 4;
  assert.throws(() => parseBudget(even), /odd integer/);
  const path = raw();
  path.gate.path = "index.html";
  assert.throws(() => parseBudget(path), /absolute path/);
});

const run = (over: Partial<RunResult> = {}): RunResult => ({
  lcpMs: 2000,
  fcpMs: 1500,
  cls: 0,
  clsExcluded: 0,
  lcpElement: "IMG x",
  bytes: {
    total: 400_000,
    js: 140 * 1024,
    css: 20_000,
    font: 99 * 1024,
    image: 140_000,
    document: 9000,
  },
  fonts: [
    { url: "http://h/fonts/a.woff2", bytes: 50_000 },
    { url: "http://h/fonts/b.woff2", bytes: 10_000 },
  ],
  requests: 15,
  keyartDoneMs: 3000,
  ...over,
});

test("median / summarize: median LCP and sizes, worst CLS", () => {
  assert.equal(median([5, 1, 3]), 3);
  assert.throws(() => median([]));
  const s = summarize([run({ lcpMs: 3000 }), run({ lcpMs: 1000, cls: 0.2 }), run({ lcpMs: 2000 })]);
  assert.equal(s.lcpMs, 2000);
  assert.deepEqual(s.lcpAll, [3000, 1000, 2000]);
  assert.equal(s.cls, 0.2);
  assert.equal(s.fontKiB, 99);
  assert.equal(s.fontFiles, 2);
});

test("judge: each budget line is enforced", () => {
  const ok = summarize([run()]);
  assert.deepEqual(judge(ok, config.budget), []);
  const bad = { ...ok, lcpMs: 2600, cls: 0.11, fontKiB: 151, fontFiles: 7, jsKiB: 151 };
  const v = judge(bad, config.budget);
  assert.equal(v.length, 5, v.join("\n"));
  assert.match(v[0]!, /LCP median 2600 ms > 2500 ms/);
});

test("judgeFonts: A1 count/size and A2 origin (safety-net subset is a violation)", () => {
  assert.deepEqual(judgeFonts(run().fonts, config.fonts), []);
  const five = Array.from({ length: 5 }, (_, i) => ({
    url: `http://h/fonts/${i}.woff2`,
    bytes: 1000,
  }));
  assert.match(judgeFonts(five, config.fonts)[0]!, /A1: 5 woff2 requests > 4/);
  const big = [{ url: "http://h/fonts/a.woff2", bytes: 151 * 1024 }];
  assert.match(judgeFonts(big, config.fonts)[0]!, /A1: woff2 151\.0 KiB > 150 KiB/);
  const net = [
    { url: "http://h/_next/static/media/PretendardVariable.subset.3.x.woff2", bytes: 1 },
  ];
  assert.match(judgeFonts(net, config.fonts)[0]!, /A2: font outside \/fonts\//);
});

test("splitCls: shifts touching the excluded area are reported apart; input shifts ignored", () => {
  const r = splitCls([
    { value: 0.3, hadRecentInput: false, sourcesExcluded: [true, false] },
    { value: 0.02, hadRecentInput: false, sourcesExcluded: [false] },
    { value: 0.5, hadRecentInput: true, sourcesExcluded: [false] },
    { value: 0.01, hadRecentInput: false, sourcesExcluded: [] },
  ]);
  assert.equal(r.excluded, 0.3);
  assert.ok(Math.abs(r.cls - 0.03) < 1e-12);
});

test("matrix: the gate condition comes first, unchanged", () => {
  const m = matrix(config.gate);
  assert.equal(m[0]?.[1], config.gate);
  assert.equal(m.length, 5);
});

test("checkAssetSizes: 2560w key art and oversized files fail; portraits checked as WebP", () => {
  const ok = new Map([
    ["assets/quest/keyart-wide-1920.avif", 280 * 1024],
    ["assets/quest/keyart-wide-1920.webp", 390 * 1024],
    ["assets/quest/char-otter-1200.webp", 100 * 1024],
    ["assets/quest/char-otter-1200.avif", 200 * 1024],
  ]);
  assert.deepEqual(checkAssetSizes(ok, config.assets), []);
  const bad = new Map([
    ["assets/quest/keyart-wide-2560.avif", 200 * 1024],
    ["assets/quest/keyart-wide-1920.avif", 301 * 1024],
    ["assets/quest/char-owl-1200.webp", 151 * 1024],
  ]);
  const v = checkAssetSizes(bad, config.assets).map((i) => i.message);
  assert.equal(v.length, 3, v.join("\n"));
  assert.match(v[0]!, /2560w > max 1920w/);
});

const head = (links: string) => `<html><head>${links}</head><body></body></html>`;
const IMG = (media: string) =>
  `<link rel="preload" as="image" type="image/avif" fetchPriority="high" imageSrcSet="/a 720w" imageSizes="100vw" media="${media}"/>`;
const FONT = `<link rel="preload" href="/fonts/dk-sans-site.abc.woff2" as="font" crossorigin="" type="font/woff2"/>`;

test("checkFirstScreenHead: two media-specific AVIF preloads + /fonts/ crossorigin font preloads", () => {
  assert.deepEqual(checkFirstScreenHead(head(IMG("(a)") + IMG("not all and (a)") + FONT)), []);
  assert.match(checkFirstScreenHead(head(IMG("(a)") + FONT))[0]!.message, /expected 2 key art/);
  assert.match(
    checkFirstScreenHead(head(IMG("(a)") + IMG("(a)") + FONT))[0]!.message,
    /distinct media/,
  );
  const noCors = FONT.replace(' crossorigin=""', "");
  assert.match(
    checkFirstScreenHead(head(IMG("(a)") + IMG("(b)") + noCors))[0]!.message,
    /crossorigin/,
  );
  assert.match(
    checkFirstScreenHead(head(IMG("(a)") + IMG("(b)")))[0]!.message,
    /expected 1-2 font preloads/,
  );
});

test("gate report: per-run values in run order, runner CPU/cores/time, violations kept", () => {
  const runs = [run({ lcpMs: 2400.04 }), run({ lcpMs: 2600 }), run({ lcpMs: 2300 })];
  const summary = summarize(runs);
  const runner = runnerInfo("140.0.0.0", { CI_JOB_ID: "7" }, new Date("2026-12-15T00:00:00Z"));
  assert.equal(runner.measuredAt, "2026-12-15T00:00:00.000Z");
  assert.ok(runner.cpuCores >= 1 && runner.cpuModel.length > 0);
  assert.equal(runner.ci.job, "7");
  const r = gateReport(runner, config, summary, runs, judge(summary, config.budget));
  assert.deepEqual(r.perRun.lcpMs, [2400, 2600, 2300]);
  assert.equal(r.perRun.fontKiB.length, 3);
  assert.equal(r.summary.lcpMs, 2400.04);
  assert.deepEqual(r.violations, []);
  assert.equal(r.condition.runs, 5);
});
