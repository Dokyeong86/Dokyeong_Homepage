/**
 * `node scripts/ci/sast-gate.ts <report>` — SAST gate (HP-020 C-9, BASELINE SEC-03, HP-036 §3).
 *
 * `<report>` is a GitLab SAST JSON report, a SARIF file, or a directory of `*.sarif` files (CodeQL
 * `analyze` output on GitHub Actions). SARIF results are mapped to severities through the rule's
 * `security-severity` (CVSS-like: ≥ 9 Critical, ≥ 7 High, ≥ 4 Medium, > 0 Low, else Info).
 * Analyzers do not fail the run on findings by themselves, so this gate does:
 * - no report, invalid JSON or no `vulnerabilities` array → fail (a silent analyzer is not a pass);
 * - any Critical/High finding not covered by a valid entry of scripts/ci/sast-allowlist.json → fail.
 *
 * Allowlist entry: { "id": "<vulnerability id or identifiers[].value>", "reason": "...",
 * "expires": "YYYY-MM-DD" (at most 90 days ahead), "approved_by": "architect" }.
 * Expired or malformed entries are ignored (= the finding blocks again).
 * Output is a per-severity summary only; details stay in the job artifact.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain, isoDate } from "./lib.ts";

export const BLOCKING = new Set(["Critical", "High"]);
export const MAX_ALLOWLIST_DAYS = 90;

export interface AllowlistEntry {
  id: string;
  reason: string;
  expires: string;
  approved_by: string;
}

interface Vulnerability {
  id?: unknown;
  severity?: unknown;
  identifiers?: { value?: unknown }[];
}

export interface GateResult {
  ok: boolean;
  /** Human-readable lines (no finding details). */
  lines: string[];
}

const DAY_MS = 86_400_000;

/** Entries that currently suppress findings; the rest are reported (by index) and ignored. */
export function activeAllowlist(
  entries: unknown,
  today: Date,
): { active: AllowlistEntry[]; ignored: string[] } {
  const active: AllowlistEntry[] = [];
  const ignored: string[] = [];
  if (!Array.isArray(entries)) return { active, ignored: ["allowlist is not a JSON array"] };
  const todayStr = isoDate(today);
  const latest = isoDate(new Date(today.getTime() + MAX_ALLOWLIST_DAYS * DAY_MS));
  entries.forEach((e: Partial<AllowlistEntry>, i) => {
    const valid =
      typeof e?.id === "string" &&
      e.id !== "" &&
      typeof e.reason === "string" &&
      e.reason.trim() !== "" &&
      e.approved_by === "architect" &&
      typeof e.expires === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(e.expires);
    if (!valid) ignored.push(`entry #${i}: malformed`);
    else if (e.expires! < todayStr) ignored.push(`entry #${i}: expired ${e.expires}`);
    else if (e.expires! > latest)
      ignored.push(`entry #${i}: expires more than ${MAX_ALLOWLIST_DAYS} days ahead`);
    else active.push(e as AllowlistEntry);
  });
  return { active, ignored };
}

const idsOf = (v: Vulnerability): string[] => [
  ...(typeof v.id === "string" ? [v.id] : []),
  ...(v.identifiers ?? []).flatMap((i) => (typeof i?.value === "string" ? [i.value] : [])),
];

/** Severity bucket of a SARIF `security-severity` score. */
export function sarifSeverity(score: unknown): string {
  const n = typeof score === "string" ? Number.parseFloat(score) : NaN;
  if (!Number.isFinite(n)) return "Unknown";
  if (n >= 9) return "Critical";
  if (n >= 7) return "High";
  if (n >= 4) return "Medium";
  if (n > 0) return "Low";
  return "Info";
}

/**
 * SARIF (one or more documents) → the `{ vulnerabilities: [{ id, severity }] }` shape of the GitLab
 * report. Returns undefined when the text is not SARIF (no `runs` array).
 */
export function sarifToReport(texts: readonly string[]): string | undefined {
  const vulnerabilities: { id: string; severity: string }[] = [];
  for (const text of texts) {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      return undefined;
    }
    const runs = (doc as { runs?: unknown })?.runs;
    if (!Array.isArray(runs)) return undefined;
    for (const run of runs as {
      tool?: { driver?: { rules?: { id?: string; properties?: Record<string, unknown> }[] } };
      results?: { ruleId?: string; rule?: { id?: string } }[];
    }[]) {
      const rules = new Map(
        (run.tool?.driver?.rules ?? []).map((r) => [r.id ?? "", r.properties ?? {}]),
      );
      for (const r of run.results ?? []) {
        const id = r.ruleId ?? r.rule?.id ?? "unknown";
        vulnerabilities.push({
          id,
          severity: sarifSeverity(rules.get(id)?.["security-severity"]),
        });
      }
    }
  }
  return JSON.stringify({ vulnerabilities });
}

/** Report text from a GitLab JSON file, a SARIF file or a directory of SARIF files. */
export function readReport(path: string): string | undefined {
  if (!existsSync(path)) return undefined;
  if (statSync(path).isDirectory()) {
    const files = readdirSync(path).filter((f) => f.endsWith(".sarif"));
    if (files.length === 0) return undefined;
    return sarifToReport(files.map((f) => readFileSync(join(path, f), "utf8")));
  }
  const text = readFileSync(path, "utf8");
  return path.endsWith(".sarif") ? sarifToReport([text]) : text;
}

export function evaluateReport(
  reportText: string | undefined,
  allowlist: unknown,
  today: Date = new Date(),
): GateResult {
  if (reportText === undefined)
    return { ok: false, lines: ["FAIL: SAST report not found (analyzer did not produce it)"] };
  let report: unknown;
  try {
    report = JSON.parse(reportText);
  } catch {
    return { ok: false, lines: ["FAIL: SAST report is not valid JSON"] };
  }
  const vulns = (report as { vulnerabilities?: unknown })?.vulnerabilities;
  if (!Array.isArray(vulns))
    return { ok: false, lines: ["FAIL: SAST report has no 'vulnerabilities' array"] };

  const { active, ignored } = activeAllowlist(allowlist, today);
  const allowed = new Set(active.map((e) => e.id));
  const counts = new Map<string, number>();
  let blocking = 0;
  let suppressed = 0;
  for (const v of vulns as Vulnerability[]) {
    const severity = typeof v?.severity === "string" ? v.severity : "Unknown";
    counts.set(severity, (counts.get(severity) ?? 0) + 1);
    if (!BLOCKING.has(severity)) continue;
    if (idsOf(v).some((id) => allowed.has(id))) suppressed += 1;
    else blocking += 1;
  }
  const order = ["Critical", "High", "Medium", "Low", "Info", "Unknown"];
  const rank = (s: string) => (order.includes(s) ? order.indexOf(s) : order.length);
  const summary = [...counts.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((s) => `${s}=${counts.get(s)}`)
    .join(" ");
  const lines = [
    `findings: ${vulns.length}${summary ? ` (${summary})` : ""}`,
    `allowlist: ${active.length} active, ${ignored.length} ignored${ignored.length ? ` [${ignored.join("; ")}]` : ""}`,
    `Critical/High: ${blocking} blocking, ${suppressed} allowlisted`,
  ];
  return blocking > 0
    ? {
        ok: false,
        lines: [...lines, "FAIL: Critical/High findings — see the SAST report artifact"],
      }
    : { ok: true, lines: [...lines, "ok"] };
}

function main(argv: string[]): number {
  const reportPath = argv[0] ?? "gl-sast-report.json";
  const allowlistPath =
    argv[1] ?? join(dirname(fileURLToPath(import.meta.url)), "sast-allowlist.json");
  const report = readReport(reportPath);
  let allowlist: unknown;
  try {
    allowlist = JSON.parse(readFileSync(allowlistPath, "utf8"));
  } catch {
    console.error(`[sast-gate] FAIL: cannot read allowlist ${allowlistPath}`);
    return 1;
  }
  const result = evaluateReport(report, allowlist);
  for (const line of result.lines) (result.ok ? console.log : console.error)(`[sast-gate] ${line}`);
  return result.ok ? 0 : 1;
}

if (isMain(import.meta.url)) process.exit(main(process.argv.slice(2)));
