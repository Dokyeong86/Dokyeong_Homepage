/**
 * SEC-40 (REVIEW-HP-103a m3): published images carry no EXIF / XMP (and so no GPS, which lives in
 * one of the two) metadata.
 *
 * Approach: a small structural reader per container format we ship (AVIF/HEIF = ISOBMFF, WebP =
 * RIFF, JPEG segments, PNG chunks, SVG text) plus a byte scan for the unmistakable payload headers
 * ("Exif\0\0", the XMP packet / namespace). No dependency: `sharp` is only present as Next's optional
 * transitive dependency (native libvips binary, not declared by this workspace), and adding it for a
 * build check would be a new native dependency (SEC-02) — see docs/dev/HP-103a.md "Round 2".
 * The structural readers find metadata items even when the payload is compressed or stored apart
 * (AVIF Exif items live in `mdat`); the byte scan catches containers this file does not model.
 * Unknown formats are reported so a new image type cannot slip past the check silently.
 */

const ascii = (bytes: Uint8Array, start: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(start, Math.min(bytes.length, start + length)));

function indexOf(haystack: Uint8Array, needle: string): number {
  const first = needle.charCodeAt(0);
  outer: for (let i = haystack.indexOf(first); i >= 0; i = haystack.indexOf(first, i + 1)) {
    if (i + needle.length > haystack.length) return -1;
    for (let j = 1; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle.charCodeAt(j)) continue outer;
    }
    return i;
  }
  return -1;
}

const u16be = (b: Uint8Array, o: number) => ((b[o] ?? 0) << 8) | (b[o + 1] ?? 0);
const u32be = (b: Uint8Array, o: number) => u16be(b, o) * 0x10000 + u16be(b, o + 2);
const u32le = (b: Uint8Array, o: number) =>
  (b[o] ?? 0) + (b[o + 1] ?? 0) * 0x100 + (b[o + 2] ?? 0) * 0x10000 + (b[o + 3] ?? 0) * 0x1000000;

/** Payload markers that never occur by chance in compressed image data (≥ 6 distinct bytes). */
const BYTE_MARKERS: [string, string][] = [
  ["Exif\0\0", "EXIF payload"],
  ["<x:xmpmeta", "XMP packet"],
  ["http://ns.adobe.com/xap/1.0/", "XMP namespace"],
  ["<?xpacket", "XMP packet"],
];

interface Box {
  type: string;
  start: number;
  end: number;
  body: number;
}

/** ISOBMFF boxes in [start, end). */
function boxes(b: Uint8Array, start: number, end: number): Box[] {
  const out: Box[] = [];
  let at = start;
  while (at + 8 <= end) {
    let size = u32be(b, at);
    const type = ascii(b, at + 4, 4);
    let header = 8;
    if (size === 1) {
      size = u32be(b, at + 8) * 0x100000000 + u32be(b, at + 12);
      header = 16;
    } else if (size === 0) {
      size = end - at;
    }
    if (size < header || at + size > end) break;
    out.push({ type, start: at, end: at + size, body: at + header });
    at += size;
  }
  return out;
}

// uuid box carrying XMP (Adobe XMP spec part 3).
const XMP_UUID = "be7acfcb97a942e89c71999491e3afac";

function isobmff(b: Uint8Array): string[] {
  const found: string[] = [];
  for (const top of boxes(b, 0, b.length)) {
    if (top.type === "uuid") {
      const uuid = [...b.subarray(top.body, top.body + 16)]
        .map((x) => x.toString(16).padStart(2, "0"))
        .join("");
      if (uuid === XMP_UUID) found.push("XMP (uuid box)");
    }
    if (top.type !== "meta") continue;
    // meta is a FullBox: 4 bytes version/flags before its children.
    for (const child of boxes(b, top.body + 4, top.end)) {
      if (child.type !== "iinf") continue;
      const version = b[child.body] ?? 0;
      const first = child.body + 4 + (version === 0 ? 2 : 4);
      for (const infe of boxes(b, first, child.end)) {
        if (infe.type !== "infe") continue;
        const v = b[infe.body] ?? 0;
        if (v < 2) continue;
        const typeAt = infe.body + 4 + (v === 2 ? 2 : 4) + 2;
        const itemType = ascii(b, typeAt, 4);
        if (itemType === "Exif") found.push("EXIF (HEIF item)");
        if (itemType === "mime") {
          const rest = ascii(b, typeAt + 4, infe.end - typeAt - 4);
          if (/rdf\+xml|xmp/i.test(rest)) found.push("XMP (HEIF mime item)");
        }
      }
    }
  }
  return found;
}

function riff(b: Uint8Array): string[] {
  const found: string[] = [];
  let at = 12;
  while (at + 8 <= b.length) {
    const type = ascii(b, at, 4);
    const size = u32le(b, at + 4);
    if (type === "EXIF") found.push("EXIF (WebP chunk)");
    if (type === "XMP ") found.push("XMP (WebP chunk)");
    at += 8 + size + (size % 2);
  }
  return found;
}

function jpeg(b: Uint8Array): string[] {
  const found: string[] = [];
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1] ?? 0;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) break; // start of scan / end of image
    const length = u16be(b, at + 2);
    const payload = ascii(b, at + 4, 32);
    if (marker === 0xe1 && payload.startsWith("Exif\0")) found.push("EXIF (JPEG APP1)");
    if (marker === 0xe1 && payload.startsWith("http://ns.adobe.com/")) {
      found.push("XMP (JPEG APP1)");
    }
    if (marker === 0xed) found.push("IPTC/Photoshop (JPEG APP13)");
    at += 2 + length;
  }
  return found;
}

function png(b: Uint8Array): string[] {
  const found: string[] = [];
  let at = 8;
  while (at + 12 <= b.length) {
    const length = u32be(b, at);
    const type = ascii(b, at + 4, 4);
    if (type === "eXIf") found.push("EXIF (PNG eXIf)");
    if (type === "iTXt" || type === "tEXt" || type === "zTXt") {
      const keyword = ascii(b, at + 8, Math.min(length, 80)).split("\0", 1)[0] ?? "";
      if (/^XML:com\.adobe\.xmp$|^Raw profile type (exif|xmp|APP1)$/i.test(keyword)) {
        found.push(`metadata (PNG ${type} ${keyword})`);
      }
    }
    if (type === "IEND") break;
    at += 12 + length;
  }
  return found;
}

/** Metadata found in one image file (empty = clean). `name` decides the container format. */
export function findImageMetadata(name: string, bytes: Uint8Array): string[] {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const found: string[] = [];
  if (ext === "avif" || ext === "heic" || ext === "heif") found.push(...isobmff(bytes));
  else if (ext === "webp") found.push(...riff(bytes));
  else if (ext === "jpg" || ext === "jpeg") found.push(...jpeg(bytes));
  else if (ext === "png") found.push(...png(bytes));
  else if (ext === "svg") {
    if (/<metadata\b|rdf:RDF|x:xmpmeta/i.test(new TextDecoder().decode(bytes))) {
      found.push("SVG <metadata>/RDF");
    }
  } else {
    found.push(`unsupported image type .${ext} (extend scripts/image-metadata.ts)`);
  }
  for (const [marker, label] of BYTE_MARKERS) {
    if (indexOf(bytes, marker) >= 0) found.push(label);
  }
  return [...new Set(found)];
}
