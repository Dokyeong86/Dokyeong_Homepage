import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type OutputExpectations,
  checkImages,
  checkInternalLinks,
  checkLeaks,
  checkMarkup,
  checkPreview,
} from "../scripts/output-checks.ts";

const page = (body: string, head = "") =>
  `<!DOCTYPE html><html lang="ko"><head>${head}</head><body>${body}</body></html>`;

const expect: OutputExpectations = {
  mode: "production",
  anonymizedNames: ["Secret Corp"],
  draftPaths: ["/quests/draft-a"],
  manifestUrls: new Set([
    "/assets/quest/a-600.webp",
    "/assets/quest/a-600.avif",
    "/assets/quest/og.jpg",
  ]),
  siteUrl: "https://dokyeong.invalid",
};

const files = (entries: Record<string, string>) => new Map(Object.entries(entries));

test("valid page passes every markup rule", () => {
  const html = page(
    '<h1>t</h1><h2>a</h2><h3>b</h3><h2>c</h2><img src="/x" alt=""/><a href="https://x" target="_blank" rel="noopener noreferrer">x</a>',
  );
  assert.deepEqual(checkMarkup(files({ "index.html": html })), []);
});

test("AC-152: inline style attribute fails (script bodies are ignored)", () => {
  const issues = checkMarkup(
    files({ "a.html": page('<h1 style="color:red">t</h1><script>"<p style=1>"</script>') }),
  );
  assert.deepEqual(
    issues.map((i) => i.rule),
    ["AC-152"],
  );
});

test("AC-015: form and input elements fail", () => {
  const issues = checkMarkup(files({ "a.html": page('<h1>t</h1><form><input name="e"></form>') }));
  assert.deepEqual(
    issues.map((i) => i.rule),
    ["AC-015", "AC-015"],
  );
});

test("AC-125: video and canvas fail", () => {
  const issues = checkMarkup(
    files({ "a.html": page("<h1>t</h1><video></video><canvas></canvas>") }),
  );
  assert.deepEqual(
    issues.map((i) => i.rule),
    ["AC-125", "AC-125"],
  );
});

test("AC-114: img without alt fails", () => {
  const issues = checkMarkup(files({ "a.html": page('<h1>t</h1><img src="/a.webp">') }));
  assert.deepEqual(
    issues.map((i) => i.rule),
    ["AC-114"],
  );
});

test("AC-154: target=_blank without noopener noreferrer fails", () => {
  const issues = checkMarkup(
    files({ "a.html": page('<h1>t</h1><a href="https://x" target="_blank" rel="noopener">x</a>') }),
  );
  assert.deepEqual(
    issues.map((i) => i.rule),
    ["AC-154"],
  );
});

test("AC-134: exactly one h1 and no skipped heading levels", () => {
  assert.deepEqual(
    checkMarkup(files({ "a.html": page("<h1>a</h1><h1>b</h1>") })).map((i) => i.rule),
    ["AC-134"],
  );
  assert.deepEqual(
    checkMarkup(files({ "a.html": page("<h2>a</h2>") })).map((i) => i.message),
    ["h1 0개 (정확히 1개 필요)", "heading 레벨 건너뜀: h0 → h2"],
  );
  assert.match(
    checkMarkup(files({ "a.html": page("<h1>a</h1><h3>b</h3>") }))[0]?.message ?? "",
    /h1 → h3/,
  );
});

test("AC-107: broken internal links and anchors fail, valid ones pass", () => {
  const out = files({
    "index.html": page(
      '<a href="/character#skill-sales">s</a><a href="/quests/a">q</a><a href="#top">t</a><span id="top"></span>',
    ),
    "character.html": page('<li id="skill-sales"></li>'),
    "quests/a.html": page(""),
  });
  assert.deepEqual(checkInternalLinks(out, new Set()), []);
  const broken = files({
    "index.html": page(
      '<a href="/quests/missing">q</a><a href="/character#skill-nope">s</a><a href="/cv#work">c</a>',
    ),
    "character.html": page('<li id="skill-sales"></li>'),
  });
  assert.deepEqual(
    checkInternalLinks(broken, new Set()).map((i) => i.message),
    [
      "깨진 내부 링크 /quests/missing (대상 파일 없음)",
      '깨진 앵커 /character#skill-nope (character.html에 id="skill-nope" 없음)',
      "깨진 내부 링크 /cv#work (대상 파일 없음)",
    ],
  );
  // Non-HTML files (sitemap, images) resolve against the full file list.
  assert.deepEqual(
    checkInternalLinks(
      files({ "a.html": page('<a href="/sitemap.xml">x</a>') }),
      new Set(["sitemap.xml"]),
    ),
    [],
  );
});

test("AC-110: images and OG images must come from the manifest", () => {
  const ok = page(
    '<picture><source srcset="/assets/quest/a-600.avif 600w"/><img src="/assets/quest/a-600.webp" alt=""/></picture>',
    '<meta property="og:image" content="https://dokyeong.invalid/assets/quest/og.jpg"/>',
  );
  assert.deepEqual(checkImages(files({ "a.html": ok }), expect), []);
  const bad = page(
    '<img src="/assets/quest/b.webp" alt=""/>',
    '<meta property="og:image" content="https://cdn.example.com/x.png"/>',
  );
  assert.deepEqual(
    checkImages(files({ "a.html": bad }), expect).map((i) => i.rule),
    ["AC-110", "AC-110"],
  );
});

test("AC-106: anonymized names anywhere in out/ (HTML, RSC payload, XML) fail", () => {
  const issues = checkLeaks(
    files({ "a.html": page("<p>ok</p>"), "a.txt": '0:["Secret Corp"]' }),
    expect,
  );
  assert.deepEqual(
    issues.map((i) => `${i.rule} ${i.file}`),
    ["AC-106 a.txt"],
  );
});

test("AC-062: draft pages or links fail in production, not in preview", () => {
  const out = files({
    "quests/draft-a.html": page("<h1>d</h1>"),
    "index.html": page('<a href="/quests/draft-a">d</a>'),
  });
  assert.equal(checkLeaks(out, expect).filter((i) => i.rule === "AC-062").length, 2);
  assert.deepEqual(checkLeaks(out, { ...expect, mode: "preview" }), []);
});

test("AC-109: preview pages need noindex + PREVIEW band; production pages must not have the band", () => {
  const plain = page("<h1>t</h1>");
  const previewPage = page(
    '<p data-preview-band="">PREVIEW</p>',
    '<meta name="robots" content="noindex, nofollow"/>',
  );
  assert.equal(checkPreview(files({ "a.html": plain }), "preview").length, 1);
  assert.deepEqual(checkPreview(files({ "a.html": previewPage }), "preview"), []);
  assert.equal(checkPreview(files({ "a.html": previewPage }), "production").length, 1);
  assert.deepEqual(checkPreview(files({ "a.html": plain }), "production"), []);
});
