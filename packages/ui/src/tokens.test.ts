import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cssVar } from "./index.ts";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");

test("cssVar maps a token name to its generated custom property (no fallback argument)", () => {
  assert.equal(cssVar("color.text.primary"), "var(--dk-color-text-primary)");
  assert.equal(cssVar("font.letterSpacing.tight"), "var(--dk-font-letter-spacing-tight)");
  assert.equal(cssVar("typography.ui.fontSize"), "var(--dk-type-ui-font-size)");
  assert.equal(cssVar.length, 1);
});

test("shared components cannot reference quest tokens or unknown names (REVIEW-HP-014 m2)", () => {
  const dir = mkdtempSync(join(PKG, ".tmp-types-"));
  try {
    writeFileSync(
      join(dir, "probe.ts"),
      [
        'import { cssVar } from "../src/tokens.ts";',
        'cssVar("space.8");',
        "// @ts-expect-error quest token is not common",
        'cssVar("color.quest.rarity");',
        "// @ts-expect-error unknown token",
        'cssVar("color.text.nope");',
        "// @ts-expect-error no fallback argument",
        'cssVar("space.8", "8px");',
      ].join("\n"),
    );
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({ extends: "../tsconfig.json", include: ["probe.ts"] }),
    );
    const tsc = join(PKG, "node_modules", ".bin", "tsc");
    const r = spawnSync(tsc, ["-p", join(dir, "tsconfig.json")], { encoding: "utf8", cwd: dir });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  void tmpdir;
});
