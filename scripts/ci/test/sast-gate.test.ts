import { test } from "node:test";
import assert from "node:assert/strict";
import { activeAllowlist, evaluateReport } from "../sast-gate.ts";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import { readReport, sarifSeverity, sarifToReport } from "../sast-gate.ts";

const TODAY = new Date("2026-12-13T12:00:00Z");
const report = (vulns: unknown[]) => JSON.stringify({ version: "15.0.0", vulnerabilities: vulns });
const high = { id: "v-high-1", severity: "High", identifiers: [{ value: "semgrep.rule.x" }] };
const entry = (over: Record<string, unknown> = {}) => ({
  id: "v-high-1",
  reason: "false positive: test fixture only",
  expires: "2027-01-31",
  approved_by: "architect",
  ...over,
});

test("missing report fails", () => {
  assert.equal(evaluateReport(undefined, [], TODAY).ok, false);
});

test("invalid JSON and missing vulnerabilities array fail", () => {
  assert.equal(evaluateReport("{not json", [], TODAY).ok, false);
  assert.equal(evaluateReport(JSON.stringify({ version: "15" }), [], TODAY).ok, false);
});

test("an empty vulnerabilities array passes", () => {
  const r = evaluateReport(report([]), [], TODAY);
  assert.equal(r.ok, true);
  assert.match(r.lines[0]!, /findings: 0/);
});

test("one High finding fails; Medium/Low do not", () => {
  assert.equal(evaluateReport(report([high]), [], TODAY).ok, false);
  assert.equal(evaluateReport(report([{ ...high, severity: "Critical" }]), [], TODAY).ok, false);
  const r = evaluateReport(
    report([
      { id: "m", severity: "Medium" },
      { id: "l", severity: "Low" },
    ]),
    [],
    TODAY,
  );
  assert.equal(r.ok, true);
  assert.match(r.lines[0]!, /Medium=1 Low=1/);
});

test("an active allowlist entry suppresses by id or identifier value", () => {
  assert.equal(evaluateReport(report([high]), [entry()], TODAY).ok, true);
  assert.equal(evaluateReport(report([high]), [entry({ id: "semgrep.rule.x" })], TODAY).ok, true);
});

test("expired, too-long, unapproved or reason-less entries are ignored (= block)", () => {
  for (const bad of [
    entry({ expires: "2026-12-12" }),
    entry({ expires: "2027-06-01" }),
    entry({ approved_by: "dev" }),
    entry({ reason: " " }),
    entry({ expires: "31/01/2027" }),
  ]) {
    assert.equal(evaluateReport(report([high]), [bad], TODAY).ok, false, JSON.stringify(bad));
  }
  const { active, ignored } = activeAllowlist([entry({ expires: "2026-12-12" })], TODAY);
  assert.equal(active.length, 0);
  assert.match(ignored[0]!, /expired/);
});

test("a non-array allowlist fails closed", () => {
  assert.equal(evaluateReport(report([high]), { id: "v-high-1" }, TODAY).ok, false);
});

test("output is a summary only (no finding details)", () => {
  const r = evaluateReport(report([high]), [], TODAY);
  assert.ok(r.lines.every((l) => !l.includes("semgrep.rule.x") && !l.includes("v-high-1")));
});

// --- SARIF (CodeQL on GitHub Actions, HP-036 §3) ---------------------------------------------

const sarif = (results: { ruleId: string }[], rules: { id: string; sev?: string }[]) =>
  JSON.stringify({
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "CodeQL",
            rules: rules.map((r) => ({
              id: r.id,
              properties: r.sev === undefined ? {} : { "security-severity": r.sev },
            })),
          },
        },
        results,
      },
    ],
  });

test("sarifSeverity: security-severity buckets", () => {
  assert.equal(sarifSeverity("9.8"), "Critical");
  assert.equal(sarifSeverity("7.0"), "High");
  assert.equal(sarifSeverity("6.9"), "Medium");
  assert.equal(sarifSeverity("2"), "Low");
  assert.equal(sarifSeverity("0"), "Info");
  assert.equal(sarifSeverity(undefined), "Unknown");
});

test("SARIF: a High CodeQL result blocks, an allowlisted one passes, non-SARIF is rejected", () => {
  const today = new Date("2026-12-15T00:00:00Z");
  const text = sarifToReport([
    sarif(
      [{ ruleId: "js/xss" }, { ruleId: "js/unused" }],
      [{ id: "js/xss", sev: "7.5" }, { id: "js/unused" }],
    ),
  ]);
  assert.ok(text);
  const blocked = evaluateReport(text, [], today);
  assert.equal(blocked.ok, false);
  assert.match(blocked.lines.join("\n"), /High=1/);
  const allowed = evaluateReport(
    text,
    [
      {
        id: "js/xss",
        reason: "sanitized upstream",
        expires: "2027-01-10",
        approved_by: "architect",
      },
    ],
    today,
  );
  assert.equal(allowed.ok, true);
  assert.equal(sarifToReport(['{"vulnerabilities":[]}']), undefined);
  // Zero results is a valid, passing report (CodeQL ran).
  assert.equal(evaluateReport(sarifToReport([sarif([], [])]), [], today).ok, true);
});

test("readReport: directory of .sarif files (CodeQL output dir); empty dir = no report", () => {
  const dir = mkdtempSync(joinPath(tmpdir(), "sarif-"));
  try {
    assert.equal(readReport(dir), undefined);
    writeFileSync(
      joinPath(dir, "javascript.sarif"),
      sarif([{ ruleId: "a" }], [{ id: "a", sev: "9.1" }]),
    );
    const report = JSON.parse(readReport(dir)!);
    assert.deepEqual(report.vulnerabilities, [{ id: "a", severity: "Critical" }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
