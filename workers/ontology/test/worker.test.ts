/**
 * Worker integration test (DEV-POC-LOCAL-02 L0-6): node:test + wrangler's local API
 * (`unstable_startWorker`, workerd) — no new test framework. Needs `pnpm build:wasm` first
 * (generated/ is git-ignored; CI's `workers` job gets it from `wasm-ontology`).
 */
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { unstable_startWorker } from "wrangler";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const GOLDEN = join(ROOT, "..", "..", "crates", "ontology-core", "tests", "golden");

let worker: Awaited<ReturnType<typeof unstable_startWorker>>;

// No network: miniflare would download request.cf data from workers.cloudflare.com and wrangler
// would send usage metrics (both blocked in CI/the cloud session, and not needed for the test).
process.env.CLOUDFLARE_CF_FETCH_ENABLED = "false";
process.env.WRANGLER_SEND_METRICS = "false";

// A runtime start failure (e.g. no CA certificates in a slim image) leaves `ready` pending and
// the dispose hanging: bounded hooks + `--test-force-exit` (package.json) fail the job instead.
before(
  async () => {
    worker = await unstable_startWorker({
      config: join(ROOT, "wrangler.toml"),
      dev: { server: { port: 0 }, inspector: false, logLevel: "warn" },
    });
    await worker.ready;
  },
  { timeout: 30_000 },
);
after(
  async () => {
    await worker?.dispose();
  },
  { timeout: 10_000 },
);

const call = (path: string, init?: Parameters<typeof worker.fetch>[1]) =>
  worker.fetch(`http://worker${path}`, init);

test("GET /golden: the Wasm module loads via initSync and plans the golden event", async () => {
  const res = await call("/golden");
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; type: string; ops: number };
  assert.deepEqual(
    { ok: body.ok, type: body.type, ops: body.ops },
    {
      ok: true,
      type: "entities_merged",
      ops: 2,
    },
  );
});

test("POST /plan: golden property_set → row, canonical bytes, property op", async () => {
  const event = JSON.parse(readFileSync(join(GOLDEN, "property_set.json"), "utf8"));
  const res = await call(`/plan?owner=${event.owner}`, {
    method: "POST",
    body: JSON.stringify([event]),
  });
  assert.equal(res.status, 200);
  const { plans } = (await res.json()) as {
    plans: {
      row: { event_id: string; hlc: string; type: string };
      canonical: string;
      ops: { op: string }[];
    }[];
  };
  assert.equal(plans.length, 1);
  assert.equal(plans[0]?.row.event_id, event.id);
  assert.equal(plans[0]?.row.hlc, event.hlc, "hlc stays decimal text (> 2^53)");
  assert.equal(plans[0]?.row.type, "property_set");
  assert.deepEqual(JSON.parse(plans[0]!.canonical), event.payload);
  assert.deepEqual(
    plans[0]?.ops.map((o) => o.op),
    ["property"],
  );
});

test("POST /plan: malformed input → 400 with the JSON error (no Wasm panic/abort)", async () => {
  const bad = await call("/plan?owner=nope", { method: "POST", body: "[]" });
  assert.equal(bad.status, 400);
  assert.equal(((await bad.json()) as { error: { code: string } }).error.code, "owner_id");
  // The instance is still healthy afterwards.
  assert.equal((await call("/golden")).status, 200);
});
