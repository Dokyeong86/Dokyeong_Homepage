import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { renderHeadersFile } from "../scripts/headers.ts";
import { blocksIndexing, checkReleaseOutput } from "../scripts/release-checks.ts";

const html = (body: string, robots = "index, follow") =>
  `<!DOCTYPE html><html lang="ko"><head><meta name="robots" content="${robots}"/></head><body>${body}</body></html>`;

/** A releasable production export (shape of apps/web/out). */
function production(): Map<string, string> {
  const pages = [
    { file: "index.html", html: html("<h1>Dokyeong</h1>") },
    { file: "404.html", html: html("<h1>길을 잃었습니다</h1>", "noindex") },
    { file: "login.html", html: html("<h1>로그인</h1>", "noindex, nofollow") },
  ];
  return new Map<string, string>([
    ...pages.map((p): [string, string] => [p.file, p.html]),
    ["index.txt", '0:{"name":"Dokyeong"}'],
    ["robots.txt", "User-Agent: *\nAllow: /\nDisallow: /login\n"],
    ["sitemap.xml", "<urlset></urlset>"],
    ["_headers", renderHeadersFile(pages)],
  ]);
}

const messages = (files: Map<string, string>) =>
  checkReleaseOutput(files).map((i) => `${i.file}: ${i.message}`);

test("a production export is releasable (404 and /login may be noindex)", () => {
  assert.deepEqual(messages(production()), []);
});

test("preview markers fail regardless of any mode variable", () => {
  const files = production();
  files.set("index.html", html('<p class="preview-band" data-preview-band="">PREVIEW</p>'));
  files.set("index.txt", '0:{"tagline":"{{TBD: 한 줄 소개}}"}');
  files.set("cv.html", html("<p>{{ TBD: x }}</p>", "noindex, nofollow"));
  assert.deepEqual(messages(files), [
    "index.html: PREVIEW 띠(data-preview-band)가 있음 — preview 빌드",
    "index.txt: 콘텐츠 자리표시 {{TBD …}}가 있음",
    "cv.html: 콘텐츠 자리표시 {{TBD …}}가 있음",
    'cv.html: 색인 대상 페이지에 noindex: <meta name="robots" content="noindex, nofollow"/>',
  ]);
});

test("noindex variants on indexable pages fail; other robots values pass", () => {
  assert.equal(blocksIndexing("noindex"), true);
  assert.equal(blocksIndexing("NONE"), true);
  assert.equal(blocksIndexing("googlebot: noindex"), true);
  assert.equal(blocksIndexing("index, follow, max-image-preview:none"), false);
  assert.equal(blocksIndexing("nofollow"), false);
  const files = production();
  files.set("party.html", html("<h1>Party</h1>").replace('name="robots"', "name='googlebot'"));
  assert.deepEqual(messages(files), []);
  files.set("party.html", html("<h1>Party</h1>", "none"));
  assert.equal(messages(files).length, 1);
});

test("robots.txt Disallow: / fails; Disallow: /login does not", () => {
  const files = production();
  files.set("robots.txt", "User-Agent: *\nDisallow: /   # preview\n");
  assert.deepEqual(messages(files), [
    "robots.txt: Disallow: / (사이트 전체 색인 차단) — preview 빌드",
  ]);
});

test("_headers: preview X-Robots-Tag, missing file, /* without CSP all fail", () => {
  const files = production();
  const pages = [{ file: "404.html", html: files.get("404.html") ?? "" }];
  files.set("_headers", renderHeadersFile(pages, { preview: true }));
  assert.deepEqual(messages(files), ["_headers: /*에 X-Robots-Tag: noindex, nofollow"]);
  files.set("_headers", "/*\n  X-Content-Type-Options: nosniff\n");
  assert.deepEqual(messages(files), ["_headers: /* 규칙에 CSP 없음(기본 거부, ADR-0007 §3.2 R2)"]);
  files.delete("_headers");
  assert.deepEqual(messages(files), ["_headers: _headers 없음 — 헤더 CSP 없이 배포됨"]);
});

function writeExport(files: Map<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "dk-release-"));
  for (const [file, text] of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
}

const CLI = join(import.meta.dirname, "..", "scripts", "check-release-output.ts");

test("CLI: exit 0 for a releasable export, 1 for a preview one, with DK_CONTENT_MODE ignored", () => {
  const clean = writeExport(production());
  const dirty = production();
  dirty.set("index.html", html("<p data-preview-band>PREVIEW</p>", "noindex"));
  const preview = writeExport(dirty);
  try {
    for (const mode of ["production", "preview", ""]) {
      const env = { ...process.env, DK_CONTENT_MODE: mode };
      const ok = spawnSync(process.execPath, [CLI, clean], { env, encoding: "utf8" });
      assert.equal(ok.status, 0, ok.stderr);
      const bad = spawnSync(process.execPath, [CLI, preview], { env, encoding: "utf8" });
      assert.equal(bad.status, 1);
      assert.match(bad.stderr, /NOT releasable: 2 issue\(s\)/);
    }
    const missing = spawnSync(process.execPath, [CLI, join(clean, "nope")], { encoding: "utf8" });
    assert.equal(missing.status, 1);
  } finally {
    rmSync(clean, { recursive: true, force: true });
    rmSync(preview, { recursive: true, force: true });
  }
});
