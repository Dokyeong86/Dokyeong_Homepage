/**
 * Missing `src/tokens.json` policy (REVIEW-RUN03 n1, HP-034 ③). The file is the Design agent's
 * single source and exists now, so its absence is a regression: CI fails, a local build only
 * warns (so a fresh checkout of an unrelated package still builds).
 */

/** True when running under CI (GitHub Actions sets `CI=true`). Empty, `0` and `false` mean "not CI". */
export function isCi(env: Readonly<Record<string, string | undefined>>): boolean {
  const v = env.CI?.trim().toLowerCase();
  return v !== undefined && v !== "" && v !== "0" && v !== "false";
}

export interface MissingSource {
  /** Process exit code: 1 in CI, 0 locally. */
  exitCode: 0 | 1;
  level: "error" | "warn";
  message: string;
}

export function missingSource(env: Readonly<Record<string, string | undefined>>): MissingSource {
  return isCi(env)
    ? {
        exitCode: 1,
        level: "error",
        message:
          "[design-tokens] FAIL: src/tokens.json not found. It is the design-token single source (Design agent, HP-012); a missing file in CI is a regression (REVIEW-RUN03 n1).",
      }
    : {
        exitCode: 0,
        level: "warn",
        message:
          "[design-tokens] WARN: src/tokens.json not found - skipping CSS/TS generation (local build only; CI fails here).",
      };
}
