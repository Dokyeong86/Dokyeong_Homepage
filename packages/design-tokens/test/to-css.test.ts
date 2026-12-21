import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { isCi } from "../scripts/source.ts";
import { tokensToCss } from "../scripts/to-css.ts";

const color = (hex: string) => ({ colorSpace: "srgb", components: [0, 0, 0], hex });

/** Minimal sample following the shape of src/tokens.json (README §4 contract). */
const SAMPLE = {
  primitive: {
    color: {
      $type: "color",
      neutral: { "25": { $value: color("#FAFAF8") }, "900": { $value: color("#131417") } },
    },
    font: {
      family: { $type: "fontFamily", sans: { $value: ["Pretendard Variable", "system-ui"] } },
      size: { $type: "dimension", "300": { $value: { value: 16, unit: "px" } } },
      letterSpacing: {
        $type: "number",
        $extensions: { "com.dokyeong.unit": "em" },
        tight: { $value: -0.02 },
      },
    },
    space: { $type: "dimension", "16": { $value: { value: 16, unit: "px" } } },
    control: { $type: "dimension", "height-md": { $value: { value: 40, unit: "px" } } },
    duration: { $type: "duration", fast: { $value: { value: 120, unit: "ms" } } },
    easing: { $type: "cubicBezier", standard: { $value: [0.2, 0, 0, 1] } },
  },
  typography: {
    h1: {
      fontSize: { $type: "dimension", $value: "{primitive.font.size.300}" },
      letterSpacing: { $type: "number", $value: "{primitive.font.letterSpacing.tight}" },
    },
  },
  theme: {
    instrument: {
      light: {
        color: { $type: "color", text: { primary: { $value: "{primitive.color.neutral.900}" } } },
        shadow: {
          $type: "shadow",
          overlay: {
            $value: {
              color: { colorSpace: "srgb", components: [0, 0, 0], hex: "#000000", alpha: 0.08 },
              offsetX: { value: 0, unit: "px" },
              offsetY: { value: 8, unit: "px" },
              blur: { value: 24, unit: "px" },
              spread: { value: 0, unit: "px" },
            },
          },
        },
      },
      dark: {
        color: { $type: "color", text: { primary: { $value: "{primitive.color.neutral.25}" } } },
      },
    },
    quest: {
      dark: {
        color: { $type: "color", text: { primary: { $value: "{primitive.color.neutral.25}" } } },
      },
    },
  },
};

function blockOf(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `missing selector ${selector}`);
  return css.slice(start, css.indexOf("}", start) + 1);
}

test("rule (a): themes are emitted under the README §4.2 selectors with mode segments stripped", () => {
  const { css, skipped } = tokensToCss(SAMPLE);
  assert.deepEqual(skipped, []);
  const light = blockOf(css, ':root, [data-theme="instrument"][data-mode="light"]');
  assert.match(light, /--dk-color-text-primary: #131417;/);
  assert.match(light, /--dk-shadow-overlay: 0px 8px 24px 0px rgb\(0 0 0 \/ 0.08\);/);
  assert.match(
    css,
    /@media \(prefers-color-scheme: dark\) \{\n {2}:root:not\(\[data-mode\]\) \{\n {4}--dk-color-text-primary: #FAFAF8;/,
  );
  assert.match(
    blockOf(css, '[data-theme="instrument"][data-mode="dark"]'),
    /--dk-color-text-primary: #FAFAF8;/,
  );
  assert.match(
    blockOf(css, ':root[data-theme="quest"], [data-theme="quest"]'),
    /--dk-color-text-primary: #FAFAF8;/,
  );
  assert.doesNotMatch(css, /--dk-theme-|--dk-instrument-|--dk-light-|--dk-dark-/);
});

test("rule (b): unit-extension numbers carry their unit (letter spacing in em)", () => {
  const { css } = tokensToCss(SAMPLE);
  assert.match(css, /--dk-font-letter-spacing-tight: -0.02em;/);
  assert.match(css, /--dk-type-h1-letter-spacing: var\(--dk-font-letter-spacing-tight\);/);
  assert.doesNotMatch(css, /letter-spacing[^:]*: -?\d+(\.\d+)?;/);
});

test("rule (c): primitive colors are not exported; semantic tokens inline their values", () => {
  const { css } = tokensToCss(SAMPLE);
  assert.doesNotMatch(css, /--dk-color-neutral|--dk-primitive|--primitive/);
  assert.doesNotMatch(css, /var\(--dk-color-neutral/);
});

test("§4.1 names: primitives, typography, rem font sizes, durations, easing", () => {
  const { css } = tokensToCss(SAMPLE);
  const root = blockOf(css, ":root");
  for (const decl of [
    '--dk-font-family-sans: "Pretendard Variable", system-ui;',
    "--dk-font-size-300: 1rem;",
    "--dk-space-16: 16px;",
    "--dk-control-height-md: 40px;",
    "--dk-duration-fast: 120ms;",
    "--dk-easing-standard: cubic-bezier(0.2, 0, 0, 1);",
    "--dk-type-h1-font-size: var(--dk-font-size-300);",
  ]) {
    assert.ok(root.includes(decl), `missing ${decl}`);
  }
});

test("refuses names and values that could break out of a CSS declaration", () => {
  const { css, skipped } = tokensToCss({
    primitive: {
      space: { evil: { $value: "1px; } body { display:none" }, "bad name": { $value: "1px" } },
    },
  });
  assert.doesNotMatch(css, /display:none/);
  assert.deepEqual(skipped.sort(), ["primitive.space.bad name", "primitive.space.evil"]);
});

test("rejects a non-object document", () => {
  assert.throws(() => tokensToCss([]), TypeError);
});

const REAL = new URL("../src/tokens.json", import.meta.url);
test(
  "real src/tokens.json satisfies rules (a)-(c) with nothing skipped",
  // Local checkouts without the file skip; CI must have it (REVIEW-RUN03 n1).
  { skip: !existsSync(REAL) && !isCi(process.env) && "src/tokens.json not present (local only)" },
  () => {
    const { css, skipped } = tokensToCss(JSON.parse(readFileSync(REAL, "utf8")));
    assert.deepEqual(skipped, []);
    assert.ok(css.includes(':root, [data-theme="instrument"][data-mode="light"] {'));
    assert.ok(css.includes('[data-theme="instrument"][data-mode="dark"] {'));
    assert.ok(css.includes('[data-theme="quest"] {'));
    assert.doesNotMatch(css, /--dk-color-(neutral|blue|gold|green|red|night|art)-/);
    assert.doesNotMatch(css, /letter-spacing[^:]*: -?\d+(\.\d+)?;/);
    assert.doesNotMatch(css, /--dk-(theme|instrument|quest)-/);
  },
);
