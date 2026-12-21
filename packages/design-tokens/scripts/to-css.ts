/**
 * tokens.json (W3C DTCG) -> CSS custom properties, following the generator contract in
 * docs/design/system/README.md §4.1 (names) and §4.2 (theme selectors).
 *
 * Names (§4.1), all prefixed with `--dk-`:
 * - `primitive.color.*`                 -> NOT emitted (components use semantic tokens only)
 * - `primitive.<group>.<name>`          -> `--dk-<group>-<name>` (camelCase -> kebab-case)
 * - `typography.<style>.<prop>`         -> `--dk-type-<style>-<prop>`
 * - `theme.<theme>.<mode>.<rest>`       -> `--dk-<rest>` inside the theme selector (§4.2)
 * Values:
 * - `$type` and `$extensions["com.dokyeong.unit"]` are inherited from ancestor groups (DTCG rule).
 * - number + unit extension -> `<n><unit>` (e.g. letter spacing `-0.02em`).
 * - `primitive.font.size.*` dimensions in px -> rem (16px = 1rem). Other dimensions keep their unit.
 * - duration `{value, unit}` -> `120ms`; cubicBezier -> `cubic-bezier(...)`; fontFamily names with
 *   spaces are quoted; shadow -> `x y blur spread color`; colors with alpha -> `rgb(r g b / a)`.
 * - Aliases `{a.b.c}` -> `var(--dk-...)` when the target is an emitted global variable, otherwise the
 *   target value is inlined (e.g. primitive colors, which are not emitted).
 * Anything that cannot be formatted safely is reported in `skipped` and never emitted.
 */

export interface CssResult {
  css: string;
  skipped: string[];
}

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

export interface TokenEntry {
  value: Json;
  type: string | undefined;
  unit: string | undefined;
}

const PREFIX = "--dk-";
const UNIT_EXTENSION = "com.dokyeong.unit";
const DEFAULT_THEME = "instrument";
export const NAME_SEGMENT = /^[A-Za-z0-9_-]+$/;
// Characters that could terminate a declaration/rule or open markup are refused (CSS injection guard).
export const UNSAFE_VALUE = /[;{}<>\\]|\/\*|\*\//;
const ALIAS = /^\{([A-Za-z0-9_.-]+)\}$/;

function isObject(value: Json | undefined): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function kebab(segment: string): string {
  return segment.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

export function varName(segments: readonly string[]): string {
  return `${PREFIX}${segments.map(kebab).join("-")}`;
}

/** Flattens the token tree into path -> entry, applying DTCG $type / unit-extension inheritance. */
export function flatten(tree: Json): Map<string, TokenEntry> {
  const out = new Map<string, TokenEntry>();
  const walk = (node: Json, path: string[], type?: string, unit?: string): void => {
    if (!isObject(node)) return;
    const ext = node.$extensions;
    const ownUnit =
      isObject(ext) && typeof ext[UNIT_EXTENSION] === "string" ? ext[UNIT_EXTENSION] : unit;
    const ownType = typeof node.$type === "string" ? node.$type : type;
    if ("$value" in node) {
      out.set(path.join("."), { value: node.$value ?? null, type: ownType, unit: ownUnit });
      return;
    }
    for (const [key, child] of Object.entries(node)) {
      if (!key.startsWith("$")) walk(child, [...path, key], ownType, ownUnit);
    }
  };
  walk(tree, []);
  return out;
}

/** Global (non-theme) variable name for a token path, or undefined if it is not emitted globally. */
export function globalName(path: string): string | undefined {
  const [root, ...rest] = path.split(".");
  if (root === "primitive" && rest.length >= 2 && rest[0] !== "color") return varName(rest);
  if (root === "typography" && rest.length === 2) return varName(["type", ...rest]);
  return undefined;
}

function round(n: number): string {
  return String(Math.round(n * 10000) / 10000);
}

function formatColor(raw: { [key: string]: Json }): string | undefined {
  const alpha = typeof raw.alpha === "number" ? raw.alpha : 1;
  const comps = raw.components;
  if (
    alpha < 1 &&
    Array.isArray(comps) &&
    comps.length === 3 &&
    comps.every((c) => typeof c === "number") &&
    (raw.colorSpace === undefined || raw.colorSpace === "srgb")
  ) {
    const [r, g, b] = (comps as number[]).map((c) => Math.round(c * 255));
    return `rgb(${r} ${g} ${b} / ${alpha})`;
  }
  if (typeof raw.hex === "string" && alpha >= 1) return raw.hex;
  return undefined;
}

function formatFontName(name: string): string {
  return /^[A-Za-z-][A-Za-z0-9-]*$/.test(name) ? name : `"${name.replace(/"/g, "")}"`;
}

export class Formatter {
  private readonly tokens: Map<string, TokenEntry>;

  constructor(tokens: Map<string, TokenEntry>) {
    this.tokens = tokens;
  }

  /** Formats the token at `path`. `asReference` allows var() for aliases to emitted globals. */
  format(path: string, seen: ReadonlySet<string> = new Set()): string | undefined {
    const entry = this.tokens.get(path);
    if (entry === undefined || seen.has(path)) return undefined;
    const nextSeen = new Set(seen).add(path);
    if (typeof entry.value === "string") {
      const alias = ALIAS.exec(entry.value);
      if (alias?.[1] !== undefined) {
        const target = alias[1];
        const targetVar = globalName(target);
        if (targetVar !== undefined && this.tokens.has(target)) return `var(${targetVar})`;
        return this.format(target, nextSeen);
      }
    }
    return this.literal(path, entry, nextSeen);
  }

  private literal(path: string, entry: TokenEntry, seen: ReadonlySet<string>): string | undefined {
    const { value: raw, type, unit } = entry;
    if (typeof raw === "number") {
      return unit === undefined ? round(raw) : `${round(raw)}${unit}`;
    }
    if (typeof raw === "string") return ALIAS.test(raw) ? undefined : raw;
    if (type === "cubicBezier") {
      return Array.isArray(raw) && raw.length === 4 && raw.every((v) => typeof v === "number")
        ? `cubic-bezier(${raw.join(", ")})`
        : undefined;
    }
    if (type === "shadow") return this.shadow(raw, seen);
    if (Array.isArray(raw)) {
      if (!raw.every((v) => typeof v === "string")) return undefined;
      return (raw as string[])
        .map((n) => (type === "fontFamily" ? formatFontName(n) : n))
        .join(", ");
    }
    if (isObject(raw)) {
      if (typeof raw.value === "number" && typeof raw.unit === "string") {
        if (raw.unit === "px" && path.startsWith("primitive.font.size."))
          return `${round(raw.value / 16)}rem`;
        return `${round(raw.value)}${raw.unit}`;
      }
      if (typeof raw.hex === "string" || Array.isArray(raw.components)) return formatColor(raw);
    }
    return undefined;
  }

  private inlineOrAlias(
    raw: Json | undefined,
    seen: ReadonlySet<string>,
    type: string,
  ): string | undefined {
    if (raw === undefined) return undefined;
    if (typeof raw === "string") {
      const alias = ALIAS.exec(raw);
      return alias?.[1] !== undefined ? this.format(alias[1], seen) : raw;
    }
    return this.literal("", { value: raw, type, unit: undefined }, seen);
  }

  private shadow(raw: Json, seen: ReadonlySet<string>): string | undefined {
    const layers = Array.isArray(raw) ? raw : [raw];
    const parts: string[] = [];
    for (const layer of layers) {
      if (!isObject(layer)) return undefined;
      const color = this.inlineOrAlias(layer.color, seen, "color");
      const dims = [layer.offsetX, layer.offsetY, layer.blur, layer.spread].map((d) =>
        d === undefined ? "0" : this.inlineOrAlias(d, seen, "dimension"),
      );
      if (color === undefined || dims.some((d) => d === undefined)) return undefined;
      parts.push(`${layer.inset === true ? "inset " : ""}${dims.join(" ")} ${color}`);
    }
    return parts.join(", ");
  }
}

function themeSelector(theme: string, mode: string, modeCount: number): string[] {
  if (theme === DEFAULT_THEME && mode === "light") {
    return [`:root, [data-theme="${theme}"][data-mode="light"]`];
  }
  if (theme === DEFAULT_THEME && mode === "dark") {
    return [
      `@media (prefers-color-scheme: dark) {\n  :root:not([data-mode])`,
      `[data-theme="${theme}"][data-mode="dark"]`,
    ];
  }
  // Single-mode themes ignore data-mode (README §4.2: quest). `:root[...]` raises specificity above
  // the prefers-color-scheme default so the theme also wins on <html> without data-mode.
  if (modeCount === 1) return [`:root[data-theme="${theme}"], [data-theme="${theme}"]`];
  return [`[data-theme="${theme}"][data-mode="${mode}"]`];
}

function block(selector: string, decls: readonly string[]): string {
  if (selector.startsWith("@media")) {
    const indented = decls.map((d) => `  ${d}`);
    return `${selector} {\n${indented.join("\n")}\n  }\n}\n`;
  }
  return `${selector} {\n${decls.join("\n")}\n}\n`;
}

export function tokensToCss(document: Json): CssResult {
  if (!isObject(document))
    throw new TypeError("tokens.json must contain a JSON object at the top level");
  const tokens = flatten(document);
  const fmt = new Formatter(tokens);
  const skipped: string[] = [];
  const globals: string[] = [];
  const themes = new Map<string, Map<string, string[]>>();

  const declare = (path: string, name: string, into: string[]): void => {
    const value = fmt.format(path);
    if (value === undefined || value.length === 0 || UNSAFE_VALUE.test(value)) {
      skipped.push(path);
      return;
    }
    into.push(`  ${name}: ${value};`);
  };

  for (const path of tokens.keys()) {
    const segments = path.split(".");
    if (!segments.every((s) => NAME_SEGMENT.test(s))) {
      skipped.push(path);
      continue;
    }
    const [root] = segments;
    if (root === "primitive" && segments[1] === "color") continue; // §4.1: not emitted
    if (root === "theme") {
      const [, theme, mode, ...rest] = segments;
      if (theme === undefined || mode === undefined || rest.length === 0) {
        skipped.push(path);
        continue;
      }
      const modes = themes.get(theme) ?? new Map<string, string[]>();
      themes.set(theme, modes);
      const decls = modes.get(mode) ?? [];
      modes.set(mode, decls);
      declare(path, varName(rest), decls);
      continue;
    }
    const name = globalName(path);
    if (name === undefined) {
      skipped.push(path);
      continue;
    }
    declare(path, name, globals);
  }

  const parts = ["/* Generated by @dokyeong/design-tokens from src/tokens.json. Do not edit. */\n"];
  parts.push(block(":root", globals));
  // Default theme first so the cascade order matches README §4.2; other themes follow.
  const order = [...themes.keys()].sort((a, b) =>
    a === DEFAULT_THEME ? -1 : b === DEFAULT_THEME ? 1 : 0,
  );
  for (const theme of order) {
    const modes = themes.get(theme);
    if (modes === undefined) continue;
    const modeOrder = [...modes.keys()].sort((a, b) =>
      a === "light" ? -1 : b === "light" ? 1 : 0,
    );
    for (const mode of modeOrder) {
      for (const selector of themeSelector(theme, mode, modes.size)) {
        parts.push(block(selector, modes.get(mode) ?? []));
      }
    }
  }
  return { css: parts.join("\n"), skipped };
}
