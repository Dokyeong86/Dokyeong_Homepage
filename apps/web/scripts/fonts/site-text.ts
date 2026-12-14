/**
 * Characters the static site can render (HP-035 P1, FONT-LOADING.md A3).
 *
 * Source of truth is the build output: every HTML file's text nodes and user-visible attributes,
 * plus Hangul found in client JS chunks (UI strings a client component swaps in after hydration,
 * e.g. a toggled button label, are not in the HTML). The same function feeds the subset generator
 * (`build-subsets.sh`) and the postbuild check, so they cannot disagree.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/** Attributes whose values the browser renders or reads out (alt text, tooltips, labels…). */
const VISIBLE_ATTRS = ["alt", "title", "aria-label", "placeholder", "value", "aria-description"];

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === "#") {
      const cp =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : m;
    }
    return ENTITIES[body.toLowerCase()] ?? m;
  });
}

/**
 * Characters that never need a glyph: C0/C1 controls (tab, newline…). Spaces are kept on purpose:
 * a no-break space missing from the subset would fall back to another font file.
 */
export function isIgnorable(ch: string): boolean {
  return /^\p{Cc}$/u.test(ch);
}

function addAll(target: Set<string>, text: string): void {
  for (const ch of decodeEntities(text)) if (!isIgnorable(ch)) target.add(ch);
}

/** Rendered characters of one HTML document (scripts, styles and comments excluded). */
export function htmlChars(html: string): Set<string> {
  const out = new Set<string>();
  const body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<template\b[\s\S]*?<\/template>/gi, "");
  // Attribute values first (from the tags), then the text between tags.
  const attr = new RegExp(`\\s(?:${VISIBLE_ATTRS.join("|")})="([^"]*)"`, "gi");
  for (const tag of body.match(/<[^>]+>/g) ?? [])
    for (const m of tag.matchAll(attr)) addAll(out, m[1] ?? "");
  addAll(out, body.replace(/<[^>]+>/g, " "));
  return out;
}

const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/g;

/** Hangul in a JS bundle (string literals of client components). */
export function jsHangul(js: string): Set<string> {
  const out = new Set<string>();
  // Bundles may escape non-ASCII as \uXXXX.
  const text = js.replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) =>
    String.fromCharCode(Number.parseInt(h, 16)),
  );
  for (const ch of text.match(HANGUL) ?? []) out.add(ch);
  return out;
}

function walk(dir: string, ext: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(path, ext));
    else if (entry.name.endsWith(ext)) files.push(path);
  }
  return files;
}

/** All characters of a build output directory (`apps/web/out`). */
export function collectSiteChars(outDir: string): Set<string> {
  const chars = new Set<string>();
  for (const f of walk(outDir, ".html"))
    for (const c of htmlChars(readFileSync(f, "utf8"))) chars.add(c);
  for (const f of walk(join(outDir, "_next"), ".js"))
    for (const c of jsHangul(readFileSync(f, "utf8"))) chars.add(c);
  return chars;
}

/** Sorted by code point. */
export function sortChars(chars: Iterable<string>): string[] {
  return [...chars].sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
}

/** `U+AC00 가` per line — the committed glyph list format (diff-friendly). */
export function formatCharList(chars: Iterable<string>): string {
  return (
    sortChars(chars)
      .map((c) => `U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")} ${c}`)
      .join("\n") + "\n"
  );
}

export function parseCharList(text: string): Set<string> {
  const out = new Set<string>();
  for (const line of text.split("\n")) {
    const m = /^U\+([0-9A-F]{4,6})\b/.exec(line.trim());
    if (m?.[1]) out.add(String.fromCodePoint(Number.parseInt(m[1], 16)));
  }
  return out;
}

const isHangulOrCjk = (ch: string) => /[ᄀ-ᇿ㄰-㆏가-힣㐀-䶿一-鿿豈-﫿]/.test(ch);

/** Non-Hangul, non-ASCII characters (the "site punctuation" of the Latin subsets). */
export function sitePunctuation(chars: Iterable<string>): string[] {
  return sortChars([...chars].filter((c) => (c.codePointAt(0) ?? 0) > 0x7e && !isHangulOrCjk(c)));
}

/** A3: characters of the site missing from the subset, as postbuild issues (one per character). */
export function glyphIssues(
  site: Iterable<string>,
  covered: ReadonlySet<string>,
): { rule: string; file: string; message: string }[] {
  return sortChars([...site].filter((c) => !covered.has(c))).map((c) => ({
    rule: "A3",
    file: "src/fonts/site/sans.chars.txt",
    message: `glyph missing from DK Sans Site: U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")} "${c}" — run scripts/fonts/build-subsets.sh`,
  }));
}
