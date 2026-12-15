import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FORBIDDEN, checkManifest, checkTree, format, matchRule } from "../check-web-deps.ts";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "check-web-deps.ts");

test("ADR-0006 E2 examples are all rules of source adr", () => {
  for (const name of ["pg", "postgres", "@prisma/*", "drizzle-orm", "@aws-sdk/client-kms"])
    assert.equal(FORBIDDEN.find((r) => r.pattern === name)?.source, "adr", name);
  // All four E2 categories are covered, plus the Worker shells (DEV-POC-LOCAL-02 L0-8).
  assert.deepEqual([...new Set(FORBIDDEN.map((r) => r.category))].sort(), [
    "db-driver",
    "kms-sdk",
    "oauth-token",
    "orm",
    "worker-package",
  ]);
});

test("matchRule: exact names and @scope/* wildcards, no prefix false positives", () => {
  assert.equal(matchRule("pg")?.category, "db-driver");
  assert.equal(matchRule("@prisma/client")?.category, "orm");
  assert.equal(matchRule("@prisma/engines")?.pattern, "@prisma/*");
  assert.equal(matchRule("@auth/core")?.category, "oauth-token");
  assert.equal(matchRule("@aws-sdk/client-kms")?.category, "kms-sdk");
  for (const ok of [
    "pgpass",
    "pg-connection-string-x",
    "postgres-array",
    "@aws-sdk/client-s3",
    "prismjs",
    "react",
    "next",
    "jose",
    "@prismax/x",
  ])
    assert.equal(matchRule(ok), undefined, ok);
});

test("REVIEW-HP-034 m1: whole @supabase scope, better-auth and the Workers OAuth provider", () => {
  for (const name of ["@supabase/supabase-js", "@supabase/postgrest-js", "@supabase/auth-js"])
    assert.equal(matchRule(name)?.pattern, "@supabase/*", name);
  assert.equal(matchRule("@supabase/auth-js")?.category, "db-driver");
  for (const name of [
    "better-auth",
    "@better-auth/core",
    "@better-auth/passkey",
    "@cloudflare/workers-oauth-provider",
  ])
    assert.equal(matchRule(name)?.category, "oauth-token", name);
  // Neighbours stay allowed.
  for (const ok of ["better-sqlite", "@cloudflare/workers-types", "supabase-like"])
    assert.equal(matchRule(ok), undefined, ok);
});

test("L0-8: apps/web must not depend on a Worker shell package (@dokyeong/worker-*)", () => {
  assert.equal(matchRule("@dokyeong/worker-ontology")?.category, "worker-package");
  assert.equal(matchRule("@dokyeong/worker-idp")?.category, "worker-package");
  for (const ok of ["@dokyeong/design-tokens", "@dokyeong/ui", "@dokyeong/workers"])
    assert.equal(matchRule(ok), undefined, ok);
  const f = checkManifest({ dependencies: { "@dokyeong/worker-ontology": "workspace:*" } });
  assert.equal(f[0]?.rule.category, "worker-package");
});

test("checkManifest: every dependency field is checked", () => {
  const f = checkManifest({
    name: "@dokyeong/web",
    dependencies: { next: "16.5.1", pg: "8.0.0" },
    devDependencies: { "drizzle-kit": "1.0.0" },
    optionalDependencies: { "@aws-sdk/client-kms": "3.0.0" },
    peerDependencies: { "next-auth": "5" },
  });
  assert.deepEqual(
    f.map((x) => x.name),
    ["pg", "drizzle-kit", "@aws-sdk/client-kms", "next-auth"],
  );
  assert.deepEqual(f[0]?.path, ["@dokyeong/web", "pg"]);
  assert.deepEqual(checkManifest({ dependencies: { next: "16.5.1", react: "19.3.1" } }), []);
});

const tree = (deps: object, devDeps: object = {}) => [
  { name: "@dokyeong/other", dependencies: { pg: { version: "8.0.0" } } },
  { name: "@dokyeong/web", dependencies: deps, devDependencies: devDeps },
];

test("checkTree: transitive and dev matches with their path; other projects ignored", () => {
  const f = checkTree(
    tree(
      {
        next: {
          version: "16.5.1",
          dependencies: {
            "some-lib": { version: "1.0.0", dependencies: { postgres: { version: "3.4.0" } } },
          },
        },
      },
      { wrangler: { version: "4.0.0", dependencies: { "@prisma/client": { version: "6.0.0" } } } },
    ),
  );
  assert.equal(f.length, 2);
  assert.deepEqual(f[0]?.path, ["@dokyeong/web", "next", "some-lib", "postgres"]);
  assert.equal(f[0]?.version, "3.4.0");
  assert.deepEqual(f[1]?.path, ["@dokyeong/web", "wrangler", "@prisma/client"]);
  assert.match(
    format(f[0]!),
    /postgres@3\.4\.0 \[db-driver, rule postgres \(adr\)\] via tree: @dokyeong\/web > next > some-lib > postgres/,
  );
});

test("checkTree: the same name@version reached twice is reported once; clean tree is empty", () => {
  const f = checkTree(
    tree({
      a: { version: "1.0.0", dependencies: { ioredis: { version: "5.0.0" } } },
      b: { version: "1.0.0", dependencies: { ioredis: { version: "5.0.0" } } },
    }),
  );
  assert.equal(f.length, 1);
  assert.deepEqual(checkTree(tree({ next: { version: "16.5.1" } })), []);
});

test("checkTree: malformed input fails loudly", () => {
  assert.throws(() => checkTree({}), /JSON array/);
  assert.throws(() => checkTree([{ name: "x" }]), /@dokyeong\/web not found/);
});

test("CLI: saved pnpm list with a forbidden package exits 1; the real manifest is clean", () => {
  const dir = mkdtempSync(join(tmpdir(), "web-deps-"));
  try {
    const bad = join(dir, "bad.json");
    writeFileSync(
      bad,
      JSON.stringify(
        tree({ x: { version: "1.0.0", dependencies: { pg: { version: "8.13.0" } } } }),
      ),
    );
    const r = spawnSync(process.execPath, [SCRIPT, bad], { encoding: "utf8" });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /pg@8\.13\.0 \[db-driver/);
    const good = join(dir, "good.json");
    writeFileSync(good, JSON.stringify(tree({ next: { version: "16.5.1" } })));
    const ok = spawnSync(process.execPath, [SCRIPT, good], { encoding: "utf8" });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
