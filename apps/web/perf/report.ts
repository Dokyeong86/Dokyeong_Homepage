/**
 * Gate report (HP-035 follow-up, REVIEW of HP-035): per-run values, runner CPU and time, so the
 * first GitLab runs can be compared for run-to-run spread and runner calibration (ADR-0010 §3.2).
 * Written to test-results/perf-gate.json (CI artifact). No automatic re-run of the gate.
 */
import { cpus, platform, release } from "node:os";
import type { GateSummary, PerfBudget, RunResult } from "./budget.ts";
import { kib } from "./budget.ts";

export interface RunnerInfo {
  measuredAt: string;
  cpuModel: string;
  cpuCores: number;
  os: string;
  node: string;
  browser: string;
  ci: { job?: string | undefined; pipeline?: string | undefined; runner?: string | undefined };
}

export function runnerInfo(
  browserVersion: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
  now = new Date(),
): RunnerInfo {
  const list = cpus();
  return {
    measuredAt: now.toISOString(),
    cpuModel: list[0]?.model.trim() ?? "unknown",
    cpuCores: list.length,
    os: `${platform()} ${release()}`,
    node: process.version,
    browser: browserVersion,
    ci: {
      job: env.CI_JOB_ID,
      pipeline: env.CI_PIPELINE_ID,
      runner: env.CI_RUNNER_DESCRIPTION,
    },
  };
}

export interface GateReport {
  runner: RunnerInfo;
  condition: PerfBudget["gate"];
  budget: PerfBudget["budget"];
  summary: GateSummary;
  /** One value per run, in run order. */
  perRun: {
    lcpMs: number[];
    fcpMs: number[];
    cls: number[];
    clsExcluded: number[];
    fontKiB: number[];
    jsKiB: number[];
    keyartDoneMs: (number | null)[];
  };
  violations: string[];
}

export function gateReport(
  runner: RunnerInfo,
  config: PerfBudget,
  summary: GateSummary,
  runs: readonly RunResult[],
  violations: string[],
): GateReport {
  const round = (x: number) => Math.round(x * 10) / 10;
  return {
    runner,
    condition: config.gate,
    budget: config.budget,
    summary,
    perRun: {
      lcpMs: runs.map((r) => round(r.lcpMs)),
      fcpMs: runs.map((r) => round(r.fcpMs)),
      cls: runs.map((r) => r.cls),
      clsExcluded: runs.map((r) => r.clsExcluded),
      fontKiB: runs.map((r) => round(kib(r.bytes.font))),
      jsKiB: runs.map((r) => round(kib(r.bytes.js))),
      keyartDoneMs: runs.map((r) => (r.keyartDoneMs === null ? null : round(r.keyartDoneMs))),
    },
    violations,
  };
}
