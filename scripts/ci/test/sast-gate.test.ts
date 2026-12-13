import { test } from "node:test";
import assert from "node:assert/strict";
import { activeAllowlist, evaluateReport } from "../sast-gate.ts";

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
