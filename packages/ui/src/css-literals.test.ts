/**
 * REVIEW-HP-014 design condition ②, GALLERY.md C2: component and gallery CSS take values only
 * from tokens.css. Forbidden: hex colors, color functions, absolute/time/angle unit literals
 * (zero excepted), and `var(--dk-…, <fallback>)`. Allowed literals = GOVERNANCE §4 only:
 * underline offset 3px, Switch track/knob 32×16 / 12px (checkbox.css).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIRS = ["src/styles", "gallery"];

const EXCEPTIONS: Record<string, readonly string[]> = {
  "src/styles/link.css": ["3px"],
  "src/styles/checkbox.css": ["32px", "16px", "12px"],
};

export function cssLiteralViolations(file: string, css: string): string[] {
  const allowed = new Set(EXCEPTIONS[file] ?? []);
  const out: string[] = [];
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"[^"]*"/g, '""');
  for (const m of body.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) out.push(`hex color ${m[0]}`);
  for (const m of body.matchAll(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/g))
    out.push(`color function ${m[0]}`);
  for (const m of body.matchAll(/var\(\s*--dk-[a-z0-9-]+\s*,/g)) out.push(`var() fallback ${m[0]}`);
  for (const m of body.matchAll(
    /(?<![\w-])(-?\d*\.?\d+)(px|rem|em|pt|pc|cm|mm|in|ms|s|deg|rad|grad|turn)\b/g,
  )) {
    const [lit, num] = m as unknown as [string, string];
    if (Number(num) === 0 || allowed.has(lit)) continue;
    out.push(`literal ${lit}`);
  }
  return out;
}

const files = DIRS.flatMap((d) => {
  const dir = join(PKG, d);
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(".css"))
        .map((f) => `${d}/${f}`)
    : [];
});

test("component and gallery CSS use tokens only (GOVERNANCE §4 exceptions)", () => {
  assert.ok(files.length >= 10, `expected CSS files, found ${files.length}`);
  const problems = files.flatMap((f) =>
    cssLiteralViolations(f, readFileSync(join(PKG, f), "utf8")).map((v) => `${f}: ${v}`),
  );
  assert.deepEqual(problems, []);
});

test("the literal checker catches what it must", () => {
  const v = (css: string, file = "x.css") => cssLiteralViolations(file, css);
  assert.equal(v("a{color:#fff}").length, 1);
  assert.equal(v("a{color:rgb(0 0 0 / 0.5)}").length, 1);
  assert.equal(v("a{color:var(--dk-color-text-primary, red)}").length, 1);
  assert.equal(v("a{width:12px}").length, 1);
  assert.equal(v("a{transition:color 120ms}").length, 1);
  assert.equal(v("a{rotate:45deg}").length, 1);
  assert.deepEqual(v("a{margin:0;padding:0px;width:50%;height:100vw}"), []);
  assert.deepEqual(v("a{width:32px}", "src/styles/checkbox.css"), []);
  assert.equal(v("a{width:32px}", "src/styles/button.css").length, 1);
  assert.deepEqual(v('a{content:"#fff 12px"}'), [], "string contents are not values");
  assert.deepEqual(v("/* 12px */ a{width:var(--dk-space-8)}"), []);
});
