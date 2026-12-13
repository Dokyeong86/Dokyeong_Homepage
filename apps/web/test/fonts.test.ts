import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const DIR = join(import.meta.dirname, "..", "src", "fonts", "pretendard");
const CSS = "pretendardvariable-dynamic-subset.css";

/** SHA256SUMS lines: "<hex>  <relative path>". */
function sums(): Map<string, string> {
  return new Map(
    readFileSync(join(DIR, "SHA256SUMS"), "utf8")
      .trim()
      .split("\n")
      .map((line) => {
        const [hash, file] = line.split(/\s+\*?/, 2) as [string, string];
        return [file, hash];
      }),
  );
}

test("vendored Pretendard files match SHA256SUMS (unmodified upstream files)", () => {
  const expected = sums();
  const onDisk = [
    "LICENSE.txt",
    CSS,
    ...readdirSync(join(DIR, "woff2-dynamic-subset")).map((f) => `woff2-dynamic-subset/${f}`),
  ].sort();
  assert.deepEqual([...expected.keys()].sort(), onDisk, "every vendored file is listed, no extras");
  for (const [file, hash] of expected) {
    const actual = createHash("sha256")
      .update(readFileSync(join(DIR, file)))
      .digest("hex");
    assert.equal(actual, hash, file);
  }
});

test("the subset CSS only references local woff2 files, each one present, with font-display swap", () => {
  const css = readFileSync(join(DIR, CSS), "utf8");
  const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => (m[1] ?? "").replace(/["']/g, ""));
  assert.equal(urls.length, 92);
  const files = new Set(readdirSync(join(DIR, "woff2-dynamic-subset")));
  for (const url of urls) {
    assert.match(url, /^\.\/woff2-dynamic-subset\/PretendardVariable\.subset\.\d+\.woff2$/);
    assert.ok(files.has(url.slice("./woff2-dynamic-subset/".length)), url);
  }
  assert.equal(css.match(/@font-face/g)?.length, 92);
  assert.equal(css.match(/font-display: swap/g)?.length, 92);
  assert.equal(css.match(/unicode-range:/g)?.length, 92);
  // The family name must match the design token stack (--dk-font-family-sans).
  assert.match(css, /font-family: 'Pretendard Variable'/);
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, ""); // the license header comment has URLs
  assert.doesNotMatch(rules, /@import|https?:|\/\//);
});

test("OFL-1.1 license text ships with the font", () => {
  const license = readFileSync(join(DIR, "LICENSE.txt"), "utf8");
  assert.match(license, /Reserved Font Name Pretendard/);
  assert.match(license, /SIL Open Font License, Version 1\.1/);
});
