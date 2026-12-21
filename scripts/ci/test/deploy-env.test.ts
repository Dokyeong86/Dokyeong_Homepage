import { test } from "node:test";
import assert from "node:assert/strict";
import { versionIdFrom } from "../deploy-env.ts";

const lines = (...entries: unknown[]) => entries.map((e) => JSON.stringify(e)).join("\n");

test("reads the version_id of the last matching wrangler output entry", () => {
  const out = lines(
    { type: "wrangler-session", version: 1 },
    { type: "deploy", version: 1, version_id: "1111-aaaa" },
    { type: "deploy", version: 1, version_id: "2222-bbbb" },
  );
  assert.equal(versionIdFrom(out), "2222-bbbb");
  assert.equal(
    versionIdFrom(lines({ type: "version-upload", version_id: "3333" }), "version-upload"),
    "3333",
  );
});

test("ignores malformed lines and unsafe ids", () => {
  assert.equal(
    versionIdFrom("not json\n" + lines({ type: "deploy", version_id: "a b\n" })),
    undefined,
  );
  assert.equal(versionIdFrom(""), undefined);
});
