/**
 * Token references for components (REVIEW-HP-014 m1·m2).
 *
 * - One typed `cssVar`: names are checked against the generated unions in
 *   `@dokyeong/design-tokens/tokens.ts`; there is no fallback argument, so no value outside the
 *   tokens can be slipped in (GOVERNANCE §3 #1).
 * - Shared components may only use `CommonTokenName` = global tokens + the semantic names every
 *   theme defines (the Instrument set). `color.quest.*` exists only under `[data-theme="quest"]`
 *   and is reserved for Quest-only components (GOVERNANCE §3 #3).
 */
import {
  type GlobalTokenName,
  type ThemeTokenName,
  cssVarNames,
} from "@dokyeong/design-tokens/tokens.ts";

export type CommonTokenName = GlobalTokenName | ThemeTokenName<"instrument">;

/** `var(--dk-…)` for a common token. */
export function cssVar(name: CommonTokenName): string {
  return `var(${cssVarNames[name]})`;
}
