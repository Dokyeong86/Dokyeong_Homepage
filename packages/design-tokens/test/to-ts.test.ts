import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tokensToCss } from "../scripts/to-css.ts";
import { tokensToTs } from "../scripts/to-ts.ts";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const REAL = JSON.parse(readFileSync(join(PKG, "src", "tokens.json"), "utf8"));

const hex = (h: string) => ({ colorSpace: "srgb", components: [0, 0, 0], hex: h });

const SAMPLE = {
  primitive: {
    color: { $type: "color", ink: { $value: hex("#131417") }, paper: { $value: hex("#FAFAF8") } },
    space: { $type: "dimension", "8": { $value: { value: 8, unit: "px" } } },
  },
  typography: { ui: { fontSize: { $type: "dimension", $value: { value: 15, unit: "px" } } } },
  theme: {
    instrument: {
      light: { color: { $type: "color", text: { primary: { $value: "{primitive.color.ink}" } } } },
      dark: { color: { $type: "color", text: { primary: { $value: "{primitive.color.paper}" } } } },
    },
    quest: {
      dark: {
        color: {
          $type: "color",
          text: { primary: { $value: "{primitive.color.paper}" } },
          quest: { rarity: { $value: hex("#E8B04B") } },
        },
      },
    },
  },
};

/** Compiles TypeScript source with the repo's tsc (strict) and returns diagnostics. */
function typecheck(source: string, extra = ""): string {
  const dir = mkdtempSync(join(tmpdir(), "tokens-ts-"));
  try {
    writeFileSync(join(dir, "tokens.ts"), source);
    writeFileSync(join(dir, "use.ts"), `import * as t from "./tokens.ts";\nvoid t;\n${extra}\n`);
    const tsc = join(PKG, "node_modules", ".bin", "tsc");
    const r = spawnSync(
      tsc,
      [
        "--noEmit",
        "--strict",
        "--target",
        "es2022",
        "--module",
        "nodenext",
        "--moduleResolution",
        "nodenext",
        "--allowImportingTsExtensions",
        join(dir, "use.ts"),
      ],
      { encoding: "utf8", cwd: dir },
    );
    return r.status === 0 ? "" : r.stdout + r.stderr;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("unions per theme, global names, values and CSS variable names", () => {
  const { ts, skipped } = tokensToTs(SAMPLE);
  assert.deepEqual(skipped, []);
  assert.match(ts, /export type ThemeName =\n {2}\| "instrument"\n {2}\| "quest";/);
  assert.match(
    ts,
    /export type ThemeMode =\n {2}\| "instrument\.dark"\n {2}\| "instrument\.light"\n {2}\| "quest\.dark";/,
  );
  assert.match(ts, /"quest":\n {4}\| "color\.quest\.rarity"\n {4}\| "color\.text\.primary";/);
  assert.match(
    ts,
    /export type GlobalTokenName =\n {2}\| "space\.8"\n {2}\| "typography\.ui\.fontSize";/,
  );
  assert.match(ts, /"instrument\.light": \{\n {4}"color\.text\.primary": "#131417",/);
  assert.match(ts, /"space\.8": "--dk-space-8",/);
  assert.match(ts, /"typography\.ui\.fontSize": "--dk-type-ui-font-size",/);
  assert.match(ts, /"color\.quest\.rarity": "--dk-color-quest-rarity",/);
  assert.doesNotMatch(ts, /ink|paper/, "primitive colors are not emitted (README §4.1)");
  assert.doesNotMatch(ts, /[ \t]$/m, "no trailing whitespace");
});

test("generated TypeScript compiles and the unions reject unknown names", () => {
  const { ts } = tokensToTs(SAMPLE);
  assert.equal(typecheck(ts, 'const ok: t.TokenName = "color.text.primary"; void ok;'), "");
  const bad = typecheck(
    ts,
    'const bad: t.ThemeTokenName<"instrument"> = "color.quest.rarity"; void bad;',
  );
  assert.match(bad, /not assignable/);
});

test("the real tokens.json: TS values equal the CSS custom property values", () => {
  const { ts, skipped } = tokensToTs(REAL);
  const { css, skipped: cssSkipped } = tokensToCss(REAL);
  assert.deepEqual(skipped, cssSkipped);
  assert.equal(typecheck(ts), "");
  // Every name → var mapping and global value appears verbatim as a declaration in tokens.css.
  const cssVarNames = [...ts.matchAll(/^ {2}"([^"]+)": "(--dk-[a-z0-9-]+)",$/gm)];
  assert.ok(cssVarNames.length > 100, `expected many tokens, got ${cssVarNames.length}`);
  for (const [, , cssName] of cssVarNames) assert.match(css, new RegExp(`${cssName}: `));
  const lightBlock = css.slice(css.indexOf(':root, [data-theme="instrument"][data-mode="light"]'));
  const lightTs = ts.slice(ts.indexOf('"instrument.light": {'));
  for (const name of ["color.text.primary", "color.focus.ring", "shadow.overlay"]) {
    const value = new RegExp(`"${name.replace(/\./g, "\\.")}": "([^"]+)"`).exec(lightTs)?.[1];
    const cssName = `--dk-${name.replace(/\./g, "-")}`;
    assert.ok(value !== undefined, name);
    assert.ok(lightBlock.includes(`${cssName}: ${value};`), `${name} = ${value}`);
  }
});

test("unsafe names and values are skipped, never emitted", () => {
  const evil = {
    primitive: {
      space: {
        $type: "dimension",
        'x"]; export const pwned = ["': { $value: { value: 1, unit: "px" } },
        ok: { $value: { value: 2, unit: "px" } },
      },
    },
    theme: {
      instrument: {
        light: { color: { text: { primary: { $type: "color", $value: "red; } body { x: y" } } } },
      },
    },
  };
  const { ts, skipped } = tokensToTs(evil);
  assert.ok(skipped.some((s) => s.startsWith('primitive.space.x"')));
  assert.ok(skipped.includes("theme.instrument.light.color.text.primary"));
  assert.doesNotMatch(ts, /pwned|body \{/);
  assert.match(ts, /"space\.ok": "2px"/);
  assert.equal(typecheck(ts), "");
});

test("output is deterministic", () => {
  assert.equal(tokensToTs(REAL).ts, tokensToTs(structuredClone(REAL)).ts);
});
