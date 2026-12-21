import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { handleRequest } from "../src/index.ts";
import { SECURITY_HEADERS } from "../src/security-headers.ts";

const BASE = "https://gateway.example.test";

function assertSecurityHeaders(res: Response): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    assert.equal(res.headers.get(name), value, `missing/incorrect header ${name}`);
  }
}

test("GET /healthz returns 200 ok with security headers", async () => {
  const res = await worker.fetch(new Request(`${BASE}/healthz`));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok", service: "gateway" });
  assert.match(res.headers.get("Content-Type") ?? "", /^application\/json/);
  assertSecurityHeaders(res);
});

test("HEAD /healthz returns 200 without a body", async () => {
  const res = await handleRequest(new Request(`${BASE}/healthz`, { method: "HEAD" }));
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "");
  assertSecurityHeaders(res);
});

test("non-GET /healthz returns 405 with Allow header", async () => {
  const res = await handleRequest(new Request(`${BASE}/healthz`, { method: "POST", body: "x" }));
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("Allow"), "GET, HEAD");
  assertSecurityHeaders(res);
});

test("unknown paths return 404 with security headers", async () => {
  for (const path of ["/", "/healthz/", "/api/v1/anything", "/HEALTHZ"]) {
    const res = await handleRequest(new Request(`${BASE}${path}`));
    assert.equal(res.status, 404, path);
    assert.deepEqual(await res.json(), { error: "not_found" });
    assertSecurityHeaders(res);
  }
});
