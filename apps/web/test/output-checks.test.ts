import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { findImageMetadata } from "../scripts/image-metadata.ts";
import {
  type OutputExpectations,
  attributes,
  checkAssetMetadata,
  checkSecurityMarkup,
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

test("attributes() parses quoted, unquoted and boolean attributes", () => {
  assert.deepEqual(attributes(`<a href="/x?a=1&amp;b=2" data-x='y' hidden id=z>`), [
    ["href", "/x?a=1&b=2"],
    ["data-x", "y"],
    ["hidden", ""],
    ["id", "z"],
  ]);
});

test("SEC-05 (m3a): on*= event handlers and javascript:/vbscript: URLs fail", () => {
  const html = page(
    [
      "<h1>t</h1>",
      '<img src="/a.webp" alt="" onerror="x()"/>',
      '<button type="button" ONCLICK=go()>b</button>',
      '<a href="  JaVa&#x09;script:alert(1)">a</a>',
      '<a href="java	script:alert(1)">tab</a>',
      '<form action="vbscript:x"></form>',
      "<script>document.body.onload = () => 1; location.href='javascript:void 0'</script>",
      '<p data-note="onload=1 javascript:">text mentioning onclick= and javascript: is fine</p>',
    ].join(""),
  );
  const messages = checkSecurityMarkup(files({ "a.html": html })).map((i) => i.message);
  assert.deepEqual(messages, [
    "이벤트 핸들러 속성 onerror: <img>",
    "이벤트 핸들러 속성 onclick: <button>",
    "href에 스크립트 URL: <a>",
    "action에 스크립트 URL: <form>",
  ]);
});

test("SEC-40 (m3b): absolute script/link/img/source URLs fail; canonical and OG meta are allowed", () => {
  const head = [
    '<link rel="canonical" href="https://dokyeong.invalid/"/>',
    '<meta property="og:image" content="https://dokyeong.invalid/assets/quest/og.jpg"/>',
    '<link rel="preconnect" href="/"/>',
    '<link rel="stylesheet" href="https://cdn.example/a.css"/>',
    '<link rel="icon" href="//cdn.example/i.svg"/>',
    '<script src="https://cdn.example/a.js"></script>',
    '<script src="/_next/static/chunks/a.js"></script>',
  ].join("");
  const body =
    '<h1>t</h1><picture><source srcset="/a-600.avif 600w, https://x.example/b.avif 1200w"/><img src="http://x.example/a.png" alt=""/></picture><a href="https://github.com/">ok</a>';
  const issues = checkSecurityMarkup(files({ "a.html": page(body, head) }));
  assert.deepEqual(
    issues.map((i) => `${i.rule} ${i.message}`),
    [
      "SEC-40 <link>의 절대 URL https://cdn.example/a.css",
      "SEC-40 <link>의 절대 URL //cdn.example/i.svg",
      "SEC-40 <script>의 절대 URL https://cdn.example/a.js",
      "SEC-40 <source>의 절대 URL https://x.example/b.avif",
      "SEC-40 <img>의 절대 URL http://x.example/a.png",
    ],
  );
});

const IMAGE_FIXTURES = join(import.meta.dirname, "fixtures", "images");

/**
 * SEC-40 (m3c): fixtures were encoded by sharp/libvips (16×16, see docs/dev/HP-103a.md Round 2):
 * `clean.*` without metadata, `exif-gps.*` with EXIF incl. a GPS IFD, `xmp.*` with an XMP packet.
 */
test("SEC-40 (m3c): EXIF/GPS and XMP are found in AVIF, WebP, JPEG and PNG; clean files pass", () => {
  const names = readdirSync(IMAGE_FIXTURES).sort();
  assert.equal(names.length, 12);
  for (const name of names) {
    const found = findImageMetadata(name, readFileSync(join(IMAGE_FIXTURES, name)));
    if (name.startsWith("clean.")) assert.deepEqual(found, [], name);
    if (name.startsWith("exif-gps."))
      assert.ok(
        found.some((f) => f.includes("EXIF")),
        name,
      );
    if (name.startsWith("xmp."))
      assert.ok(
        found.some((f) => /XMP|xmp/.test(f)),
        name,
      );
  }
});

test("SEC-40 (m3c): checkAssetMetadata reports each file; unknown image types fail closed", () => {
  const assets = new Map<string, Uint8Array>([
    ["assets/quest/a.webp", readFileSync(join(IMAGE_FIXTURES, "clean.webp"))],
    ["assets/quest/b.avif", readFileSync(join(IMAGE_FIXTURES, "exif-gps.avif"))],
    ["assets/quest/c.gif", new Uint8Array([0x47, 0x49, 0x46])],
    ["assets/quest/d.svg", new TextEncoder().encode("<svg><metadata><rdf:RDF/></metadata></svg>")],
  ]);
  const issues = checkAssetMetadata(assets);
  assert.deepEqual(
    [...new Set(issues.map((i) => i.file))],
    ["assets/quest/b.avif", "assets/quest/c.gif", "assets/quest/d.svg"],
  );
  assert.ok(issues.every((i) => i.rule === "SEC-40"));
});
