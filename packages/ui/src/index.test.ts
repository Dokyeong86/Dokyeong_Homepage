import { test } from "node:test";
import assert from "node:assert/strict";
import { UI_PACKAGE_VERSION, cssVar } from "./index.ts";

test("exports a version marker", () => {
  assert.equal(UI_PACKAGE_VERSION, "0.0.0");
});

test("cssVar maps a token path to the generated custom property name", () => {
  assert.equal(cssVar("color.text.primary"), "var(--dk-color-text-primary)");
  assert.equal(cssVar("font.letterSpacing.tight"), "var(--dk-font-letter-spacing-tight)");
  assert.equal(cssVar("space.8", "8px"), "var(--dk-space-8, 8px)");
});

test("cssVar rejects paths that could inject CSS", () => {
  for (const bad of ["", "a..b", "x) ; color:red", "a.b{"]) {
    assert.throws(() => cssVar(bad), RangeError, bad);
  }
});
