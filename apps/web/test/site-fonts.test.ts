import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadBudget } from "../perf/budget.ts";
import {
  decodeEntities,
  formatCharList,
  glyphIssues,
  htmlChars,
  jsHangul,
  parseCharList,
  sitePunctuation,
} from "../scripts/fonts/site-text.ts";
import { BASE_CHARS, charLists } from "../scripts/fonts/write-char-lists.ts";
import {
  F1_FALLBACK_FAMILY,
  FALLBACK_REFERENCE,
  facesCss,
  fallbackOverrides,
  readManifest,
} from "../scripts/fonts/write-faces.ts";

const APP = join(import.meta.dirname, "..");
const SITE = join(APP, "src", "fonts", "site");
const PUB = join(APP, "public", "fonts");
const manifest = readManifest(SITE);

// --- site-text --------------------------------------------------------------------------------

test("htmlChars: text nodes and visible attributes; scripts, styles, comments and tags ignored", () => {
  const chars = htmlChars(
    `<html><head><style>.가{content:"나"}</style><script>var 다="라"</script></head>` +
      `<body><!-- 마 --><p class="바" title="사">아 &amp; &#xAC00;&#44032;</p><img alt="자" src="차.png"></body></html>`,
  );
  assert.deepEqual([...chars].sort(), [" ", "&", "가", "사", "아", "자"].sort());
});

test("decodeEntities / jsHangul (\\u escapes) / sitePunctuation", () => {
  assert.equal(
    decodeEntities("&lt;a&gt; &quot;&#39;&nbsp;&#x1F600;&bogus;"),
    "<a> \"'\u00a0\u{1F600}&bogus;",
  );
  assert.deepEqual(
    [...jsHangul('x="\\uD55C\\uAE00";y="모션"')].sort(),
    ["글", "모", "션", "한"].sort(),
  );
  assert.deepEqual(sitePunctuation(["a", "·", "가", "「", "漢", "→"]), ["·", "→", "「"]);
});

test("char list format round-trips (U+XXXX <char>, sorted, one per line)", () => {
  const text = formatCharList(new Set(["가", "A", "·", "😀"]));
  assert.equal(text, "U+0041 A\nU+00B7 ·\nU+AC00 가\nU+1F600 😀\n");
  assert.deepEqual([...parseCharList(text)].sort(), ["A", "·", "가", "😀"].sort());
});

test("charLists: F1 = site + ASCII + NBSP; Latin = ASCII + NBSP + site punctuation", () => {
  const { sans, latin } = charLists(["가", "·", "x"]);
  const s = parseCharList(sans);
  const l = parseCharList(latin);
  for (const c of BASE_CHARS) assert.ok(s.has(c) && l.has(c), JSON.stringify(c));
  assert.ok(s.has("가") && !l.has("가"));
  assert.ok(l.has("·"));
});

test("glyphIssues (A3): one issue per missing character, with the fix command", () => {
  const issues = glyphIssues(["가", "나", "a"], new Set(["가", "a"]));
  assert.equal(issues.length, 1);
  assert.equal(issues[0]?.rule, "A3");
  assert.match(issues[0]!.message, /U\+B098 "나" — run scripts\/fonts\/build-subsets\.sh/);
});

// --- committed artifacts ----------------------------------------------------------------------

test("manifest ↔ public/fonts: every subset present with its sha256 and size; nothing else", () => {
  const listed = Object.values(manifest.files).map((f) => f.file);
  const onDisk = readdirSync(PUB).filter((f) => f.endsWith(".woff2"));
  assert.deepEqual(onDisk.sort(), [...listed].sort());
  for (const f of Object.values(manifest.files)) {
    const data = readFileSync(join(PUB, f.file));
    assert.equal(data.byteLength, f.bytes, f.file);
    const sha = createHash("sha256").update(data).digest("hex");
    assert.equal(sha, f.sha256, f.file);
    assert.ok(f.file.includes(`.${sha.slice(0, 10)}.`), `${f.file}: name carries its hash`);
  }
});

test("FONT-LOADING §2 budget: ≤ 4 files, ≤ 150 KiB in total (fonts rule of perf-budget.json)", () => {
  const { fonts } = loadBudget();
  const files = Object.values(manifest.files);
  assert.ok(files.length <= fonts.maxFiles);
  assert.ok(manifest.totalBytes / 1024 <= fonts.maxKiB, `${manifest.totalBytes} bytes`);
  assert.equal(
    manifest.totalBytes,
    files.reduce((a, f) => a + f.bytes, 0),
  );
});

test("OFL: license of each source font ships next to the subsets; F1 renamed (RFN Pretendard)", () => {
  for (const f of [
    "LICENSE-pretendard.txt",
    "LICENSE-barlow-condensed.txt",
    "LICENSE-jetbrains-mono.txt",
  ]) {
    assert.ok(existsSync(join(PUB, f)), f);
    assert.match(readFileSync(join(PUB, f), "utf8"), /SIL Open Font License/);
  }
  assert.match(
    readFileSync(join(PUB, "LICENSE-pretendard.txt"), "utf8"),
    /Reserved Font Name Pretendard/,
  );
  assert.equal(manifest.files.F1.family, "DK Sans Site");
  assert.doesNotMatch(manifest.files.F1.file, /pretendard/i);
});

test("faces.css is exactly what write-faces.ts generates from manifest.json", () => {
  assert.equal(readFileSync(join(SITE, "faces.css"), "utf8"), facesCss(manifest));
});

test("faces.css: font-display per FONT-LOADING §3 (F1 swap, F2 swap, F3/F4 optional)", () => {
  const css = facesCss(manifest);
  const block = (file: string) => css.split("@font-face").find((b) => b.includes(file)) ?? "";
  assert.match(block(manifest.files.F1.file), /font-display: swap;/);
  assert.match(block(manifest.files.F2.file), /font-display: swap;/);
  assert.match(block(manifest.files.F3.file), /font-display: optional;/);
  assert.match(block(manifest.files.F4.file), /font-display: optional;/);
  assert.match(css, new RegExp(`font-family: "${F1_FALLBACK_FAMILY}";[\\s\\S]*size-adjust: `));
});

test("fallbackOverrides: Hangul advance matched, F1 vertical metrics rescaled", () => {
  const o = fallbackOverrides(
    { ascent: 0.95, descent: 0.25, lineGap: 0, avgHangul: 0.86, avgLatin: 0.5 },
    { ...FALLBACK_REFERENCE, avgHangul: 0.92 },
  );
  assert.equal(o["size-adjust"], "93.48%");
  assert.equal(o["ascent-override"], "101.63%");
  assert.equal(o["line-gap-override"], "0.00%");
});

/** Families of a CSS custom property value or a tokens.json list, normalized. */
const families = (v: string | string[]) =>
  (Array.isArray(v) ? v : v.split(",")).map((f) => f.trim().replace(/^"|"$/g, "")).filter(Boolean);

test("stack.css = token stacks with the site families inserted (no silent drift from tokens.json)", () => {
  const tokens = JSON.parse(
    readFileSync(join(APP, "..", "..", "packages", "design-tokens", "src", "tokens.json"), "utf8"),
  );
  const fam = tokens.primitive.font.family;
  const css = readFileSync(join(SITE, "stack.css"), "utf8");
  const prop = (name: string) =>
    families(new RegExp(`--dk-font-family-${name}:\\s*([^;]+);`).exec(css)?.[1] ?? "");
  const site = ["DK Sans Site", F1_FALLBACK_FAMILY];
  assert.deepEqual(prop("sans"), [...site, ...families(fam.sans.$value)]);
  // display: Barlow first, then the site sans in front of the token's remaining families.
  const display = families(fam.display.$value);
  assert.deepEqual(prop("display"), [display[0], ...site, ...display.slice(1)]);
});

test("sans.chars.txt covers ASCII and NBSP; latin list is a subset of it", () => {
  const sans = parseCharList(readFileSync(join(SITE, "sans.chars.txt"), "utf8"));
  const latin = parseCharList(readFileSync(join(SITE, "latin.chars.txt"), "utf8"));
  for (const c of BASE_CHARS) assert.ok(sans.has(c), JSON.stringify(c));
  for (const c of latin) assert.ok(sans.has(c), JSON.stringify(c));
  assert.equal(manifest.files.F1.glyphs, sans.size);
  assert.equal(manifest.files.F2.glyphs, latin.size);
});
