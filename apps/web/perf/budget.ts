/**
 * Performance budget (ADR-0010 §3.1 rev. 1, HP-035 P6): types, loader and the pure checks used
 * by the e2e gate (e2e/perf.spec.ts), the manual matrix (perf/cli.ts) and postbuild (asset sizes,
 * first-screen preloads). The numbers live only in apps/web/perf-budget.json.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface NetworkProfile {
  name: string;
  latencyMs: number;
  downloadKbps: number;
  uploadKbps: number;
  cpuSlowdown: number;
}

export interface Condition {
  path: string;
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  mobile: boolean;
  network: NetworkProfile | null;
  settleMs: number;
  excludeFromCls: string;
}

export interface PerfBudget {
  gate: Condition & { network: NetworkProfile; runs: number };
  budget: { lcpMs: number; cls: number; fontKiB: number; fontFiles: number; jsKiB: number };
  fonts: { maxFiles: number; maxKiB: number; allowedPathPrefix: string };
  assets: {
    keyartMaxWidth: number;
    keyartAvifKiB: number;
    keyartWebpKiB: number;
    portraitWebpKiB: number;
  };
}

export const BUDGET_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "perf-budget.json");

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Loads and shape-checks perf-budget.json (a typo must fail loudly, not disable a check). */
export function loadBudget(file = BUDGET_FILE): PerfBudget {
  return parseBudget(JSON.parse(readFileSync(file, "utf8")));
}

export function parseBudget(raw: unknown): PerfBudget {
  const b = raw as PerfBudget;
  const problems: string[] = [];
  const need = (path: string, v: unknown) => {
    if (!isNum(v)) problems.push(`${path} must be a non-negative number`);
  };
  need("gate.viewport.width", b?.gate?.viewport?.width);
  need("gate.viewport.height", b?.gate?.viewport?.height);
  need("gate.deviceScaleFactor", b?.gate?.deviceScaleFactor);
  need("gate.runs", b?.gate?.runs);
  need("gate.settleMs", b?.gate?.settleMs);
  for (const k of ["latencyMs", "downloadKbps", "uploadKbps", "cpuSlowdown"] as const)
    need(`gate.network.${k}`, b?.gate?.network?.[k]);
  for (const k of ["lcpMs", "cls", "fontKiB", "fontFiles", "jsKiB"] as const)
    need(`budget.${k}`, b?.budget?.[k]);
  for (const k of ["maxFiles", "maxKiB"] as const) need(`fonts.${k}`, b?.fonts?.[k]);
  for (const k of ["keyartMaxWidth", "keyartAvifKiB", "keyartWebpKiB", "portraitWebpKiB"] as const)
    need(`assets.${k}`, b?.assets?.[k]);
  if (typeof b?.gate?.path !== "string" || !b.gate.path.startsWith("/"))
    problems.push("gate.path must be an absolute path");
  if (!Number.isInteger(b?.gate?.runs) || b.gate.runs < 1 || b.gate.runs % 2 === 0)
    problems.push("gate.runs must be an odd integer ≥ 1 (median of the runs)");
  if (typeof b?.fonts?.allowedPathPrefix !== "string")
    problems.push("fonts.allowedPathPrefix must be a string");
  if (typeof b?.gate?.excludeFromCls !== "string")
    problems.push("gate.excludeFromCls must be a CSS selector string");
  if (problems.length > 0) throw new Error(`perf-budget.json: ${problems.join("; ")}`);
  return b;
}

/** One measured page load. Sizes are encoded (transfer) bytes. */
export interface RunResult {
  lcpMs: number;
  fcpMs: number;
  cls: number;
  /** Layout shift excluded by `excludeFromCls` (reported, not judged). */
  clsExcluded: number;
  lcpElement: string;
  bytes: { total: number; js: number; css: number; font: number; image: number; document: number };
  fonts: { url: string; bytes: number }[];
  requests: number;
  /** When the key art finished loading (responseEnd), for the LCP-element discussion. */
  keyartDoneMs: number | null;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) throw new Error("median of nothing");
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
}

export const kib = (bytes: number) => bytes / 1024;

export interface GateSummary {
  lcpMs: number;
  lcpAll: number[];
  cls: number;
  clsExcluded: number;
  fontKiB: number;
  fontFiles: number;
  jsKiB: number;
  lcpElement: string;
  keyartDoneMs: number | null;
}

/** Median LCP, worst CLS (a single bad run counts), median transfer sizes. */
export function summarize(runs: readonly RunResult[]): GateSummary {
  return {
    lcpMs: median(runs.map((r) => r.lcpMs)),
    lcpAll: runs.map((r) => Math.round(r.lcpMs)),
    cls: Math.max(...runs.map((r) => r.cls)),
    clsExcluded: Math.max(...runs.map((r) => r.clsExcluded)),
    fontKiB: kib(median(runs.map((r) => r.bytes.font))),
    fontFiles: median(runs.map((r) => r.fonts.length)),
    jsKiB: kib(median(runs.map((r) => r.bytes.js))),
    lcpElement: runs[0]?.lcpElement ?? "",
    keyartDoneMs: runs[0]?.keyartDoneMs ?? null,
  };
}

/** Budget violations of a gate summary (empty = pass). */
export function judge(s: GateSummary, b: PerfBudget["budget"]): string[] {
  const v: string[] = [];
  if (s.lcpMs > b.lcpMs) v.push(`LCP median ${Math.round(s.lcpMs)} ms > ${b.lcpMs} ms`);
  if (s.cls > b.cls) v.push(`CLS ${s.cls.toFixed(3)} > ${b.cls}`);
  if (s.fontKiB > b.fontKiB) v.push(`fonts ${s.fontKiB.toFixed(1)} KiB > ${b.fontKiB} KiB`);
  if (s.fontFiles > b.fontFiles) v.push(`font files ${s.fontFiles} > ${b.fontFiles}`);
  if (s.jsKiB > b.jsKiB) v.push(`JS ${s.jsKiB.toFixed(1)} KiB > ${b.jsKiB} KiB`);
  return v;
}

/** FONT-LOADING A1/A2 on one load: count, size and origin of the woff2 requests. */
export function judgeFonts(
  fonts: readonly { url: string; bytes: number }[],
  rule: PerfBudget["fonts"],
): string[] {
  const v: string[] = [];
  const total = kib(fonts.reduce((a, f) => a + f.bytes, 0));
  if (fonts.length > rule.maxFiles) v.push(`A1: ${fonts.length} woff2 requests > ${rule.maxFiles}`);
  if (total > rule.maxKiB) v.push(`A1: woff2 ${total.toFixed(1)} KiB > ${rule.maxKiB} KiB`);
  for (const f of fonts) {
    const path = new URL(f.url).pathname;
    if (!path.startsWith(rule.allowedPathPrefix))
      v.push(`A2: font outside ${rule.allowedPathPrefix} requested: ${path}`);
  }
  return v;
}

/** A layout-shift entry as recorded in the page (sources reduced to "inside the excluded area"). */
export interface ShiftEntry {
  value: number;
  hadRecentInput: boolean;
  /** One flag per source node: true when the node is inside `excludeFromCls`. */
  sourcesExcluded: boolean[];
}

/**
 * CLS split into counted and excluded parts. ADR-0010 §3.1: before production builds exist, shifts
 * of the preview band are not judged — an entry is excluded when any of its sources lies inside
 * the band (the band's reflow moves the content below it in the same entry).
 */
export function splitCls(entries: readonly ShiftEntry[]): { cls: number; excluded: number } {
  let cls = 0;
  let excluded = 0;
  for (const e of entries) {
    if (e.hadRecentInput) continue;
    if (e.sourcesExcluded.some(Boolean)) excluded += e.value;
    else cls += e.value;
  }
  return { cls, excluded };
}
