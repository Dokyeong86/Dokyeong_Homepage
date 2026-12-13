import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { catchAllHeaders, checkPreviewArtifact } from "../check-preview-artifact.ts";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "check-preview-artifact.ts");
const HEADERS = [
  "/*",
  "  X-Content-Type-Options: nosniff",
  "  X-Robots-Tag: noindex, nofollow",
  "/_next/static/*",
  "  Cache-Control: public, max-age=31536000, immutable",
  "",
].join("\n");
const PREVIEW_HTML = '<html><body><p data-preview-band="">PREVIEW</p></body></html>';

test("preview export passes", () => {
  assert.deepEqual(checkPreviewArtifact({ headers: HEADERS, indexHtml: PREVIEW_HTML }), []);
  assert.deepEqual(catchAllHeaders(HEADERS).get("x-robots-tag"), ["noindex, nofollow"]);
});

test("X-Robots-Tag outside the /* block or with another value fails", () => {
  const elsewhere = "/*\n  X-Frame-Options: DENY\n/cv\n  X-Robots-Tag: noindex, nofollow\n";
  assert.equal(checkPreviewArtifact({ headers: elsewhere, indexHtml: PREVIEW_HTML }).length, 1);
  const noindexOnly = HEADERS.replace("noindex, nofollow", "noindex");
  assert.equal(checkPreviewArtifact({ headers: noindexOnly, indexHtml: PREVIEW_HTML }).length, 1);
});

test("a production export (no PREVIEW band) fails", () => {
  const problems = checkPreviewArtifact({ headers: HEADERS, indexHtml: "<html></html>" });
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /data-preview-band/);
});

test("missing files fail", () => {
  assert.equal(checkPreviewArtifact({ headers: undefined, indexHtml: undefined }).length, 2);
});

test("CLI exits 0 for a preview export and 1 otherwise", () => {
  const dir = mkdtempSync(join(tmpdir(), "preview-artifact-"));
  try {
    writeFileSync(join(dir, "_headers"), HEADERS);
    writeFileSync(join(dir, "index.html"), PREVIEW_HTML);
    assert.equal(spawnSync(process.execPath, [SCRIPT, dir]).status, 0);
    writeFileSync(join(dir, "index.html"), "<html></html>");
    assert.equal(spawnSync(process.execPath, [SCRIPT, dir]).status, 1);
    assert.equal(spawnSync(process.execPath, [SCRIPT]).status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
