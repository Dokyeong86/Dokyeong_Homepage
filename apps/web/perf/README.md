# Performance budget and gate (HP-035 P6, ADR-0010 §3)

- `../perf-budget.json` — the only place with budget numbers and the gate condition.
- `budget.ts` — loader/validation and pure checks (median, CLS split, font rules A1/A2).
- `measure.ts` — one cold page load in Chromium with CDP network + CPU throttling (ported from
  `docs/design/system/tools/lcp/measure.cjs`).
- `static-checks.ts` — build-time checks run by `scripts/postbuild.ts`: served image sizes and the
  title page `<head>` preloads.
- `cli.ts` — full matrix (390 DPR 1.75/3, 1440 DPR 1/2, desktop network), local/manual only.

| Command | What |
|---|---|
| `pnpm --filter @dokyeong/web test:perf` | Gate (CI `ci.yml` `web-e2e`): gate condition × 5, median LCP / worst CLS / font / JS vs budget + A1/A2 at 390 and 1440. Needs a build in `out/`. |
| `pnpm --filter @dokyeong/web perf:matrix [--runs 5] [--only 1440]` | Matrix report (JSON on stdout). |

Gate report: `test-results/perf-gate.json` (CI artifact `e2e-results` of `web-e2e`, written pass or fail) —
per-run LCP/FCP/CLS/font/JS/key art values, the summary, violations and the runner (CPU model,
cores, OS, Node, Chromium, measurement time, GitLab job/pipeline ids). Used to judge run-to-run
spread over the first GitLab runs; the gate is never re-run automatically (Architect, HP-035).

CLS: shifts with a source inside `gate.excludeFromCls` (the preview band) are reported as
`clsExcluded` and not judged until production builds exist (ADR-0010 §3.1). CLS is the sum of all
non-input shifts (conservative compared with the session-window definition).
