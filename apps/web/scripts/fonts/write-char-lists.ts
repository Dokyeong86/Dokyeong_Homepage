/**
 * `node scripts/fonts/write-char-lists.ts <out> <dest>` — glyph lists for the subsets (HP-035 P1):
 *  - sans.chars.txt: F1 coverage = every site character + ASCII + no-break space (FONT-LOADING A3:
 *    the postbuild check compares the build output against this committed file),
 *  - latin.chars.txt: F2-F4 coverage = ASCII + no-break space + site punctuation.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { collectSiteChars, formatCharList, sitePunctuation } from "./site-text.ts";

export const BASE_CHARS: readonly string[] = [
  ...Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) => String.fromCharCode(0x20 + i)),
  " ",
];

export function charLists(site: Iterable<string>): { sans: string; latin: string } {
  const chars = [...site];
  return {
    sans: formatCharList(new Set([...BASE_CHARS, ...chars])),
    latin: formatCharList(new Set([...BASE_CHARS, ...sitePunctuation(chars)])),
  };
}

const [outDir, dest] = process.argv.slice(2);
if (outDir && dest) {
  const { sans, latin } = charLists(collectSiteChars(outDir));
  writeFileSync(join(dest, "sans.chars.txt"), sans);
  writeFileSync(join(dest, "latin.chars.txt"), latin);
  console.log(
    `[fonts] glyph lists: sans ${sans.split("\n").length - 1}, latin ${latin.split("\n").length - 1}`,
  );
}
