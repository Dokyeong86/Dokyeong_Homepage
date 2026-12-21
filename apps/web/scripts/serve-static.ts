/**
 * Minimal static server for out/ used by the Playwright tests (local + CI only, never deployed).
 * Mimics Cloudflare Workers static assets (ADR-0007 §3.2) closely enough that E2E sees what a
 * visitor would:
 * - `html_handling: "auto-trailing-slash"` (default): `/x` serves x.html; `/x.html` and `/x/`
 *   redirect (307) to `/x`; `/x/index.html` and `/x` (directory with index.html) redirect to `/x/`.
 *   Behaviour for `/quests/` (quests.html and a quests/ directory without index.html) is assumed to
 *   be "redirect to /quests" — 확인 필요 on a real deployment (HP-006, ADR-0007 §5).
 * - `not_found_handling: "404-page"`: unknown paths get 404.html with status 404.
 * - `_headers` applied per **request path** (rule order, `/*` splat, comma-joined duplicates,
 *   `!` detach), minus HSTS and `upgrade-insecure-requests`, which do not apply to plain-http
 *   localhost. `_headers` itself is configuration and is never served.
 * - Edge compression: text types are gzip-encoded when the client accepts it (HP-035: the
 *   performance gate measures transfer sizes "after compression", ADR-0010 §3.1). Cloudflare may
 *   pick brotli instead, which is smaller — the gate is therefore slightly conservative.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { type HeaderRule, headersForPath, parseHeadersFile } from "./headers.ts";

const outDir = resolve(dirname(fileURLToPath(import.meta.url)), "..", "out");
const port = Number(process.env.PORT ?? "4173");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".jpg": "image/jpeg",
  ".xml": "application/xml; charset=utf-8",
};

/** Types Cloudflare compresses at the edge (fonts and images are already compressed). */
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".txt", ".json", ".svg", ".xml"]);

function loadRules(): HeaderRule[] {
  const file = join(outDir, "_headers");
  if (!existsSync(file)) throw new Error("out/_headers missing - run the web build first");
  return parseHeadersFile(readFileSync(file, "utf8"));
}

function headersFor(path: string): Record<string, string> {
  const headers = headersForPath(rules, path);
  delete headers["Strict-Transport-Security"];
  const csp = headers["Content-Security-Policy"];
  if (csp) headers["Content-Security-Policy"] = csp.replace(/;\s*upgrade-insecure-requests/g, "");
  return headers;
}

type Resolution =
  { kind: "file"; file: string; status: number } | { kind: "redirect"; location: string };

const NOT_FOUND: Resolution = { kind: "file", file: join(outDir, "404.html"), status: 404 };
/** Files in out/ that Cloudflare reads as configuration, not assets. */
const CONFIG_FILES = new Set(["/_headers", "/_redirects"]);

/** out/ file for a URL path, or undefined (path traversal: never outside out/). */
function fileAt(urlPath: string): string | undefined {
  const file = resolve(outDir, `.${urlPath}`);
  if (file !== outDir && !file.startsWith(outDir + sep)) return undefined;
  return existsSync(file) && statSync(file).isFile() ? file : undefined;
}

/** Cloudflare `auto-trailing-slash` html_handling (see the top of this file). */
function resolvePath(path: string): Resolution {
  if (CONFIG_FILES.has(path)) return NOT_FOUND;
  const serve = (urlPath: string): Resolution | undefined => {
    const file = fileAt(urlPath);
    return file ? { kind: "file", file, status: 200 } : undefined;
  };
  const redirect = (location: string): Resolution => ({ kind: "redirect", location });

  if (path.endsWith("/index.html")) {
    return fileAt(path) ? redirect(path.slice(0, -"index.html".length)) : NOT_FOUND;
  }
  if (path.endsWith(".html")) {
    return fileAt(path) ? redirect(path.slice(0, -".html".length)) : NOT_FOUND;
  }
  if (path.endsWith("/")) {
    const index = serve(`${path}index.html`);
    if (index) return index;
    if (path !== "/" && fileAt(`${path.slice(0, -1)}.html`)) return redirect(path.slice(0, -1));
    return NOT_FOUND;
  }
  if (path.endsWith("/index") && fileAt(`${path}.html`)) {
    return redirect(path.slice(0, -"index".length));
  }
  return (
    serve(path) ??
    serve(`${path}.html`) ??
    (fileAt(`${path}/index.html`) ? redirect(`${path}/`) : NOT_FOUND)
  );
}

const rules = loadRules();

createServer((req, res) => {
  let target: Resolution;
  let path = "/";
  let search = "";
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    path = decodeURIComponent(url.pathname);
    search = url.search;
    target = resolvePath(path);
  } catch {
    target = { kind: "file", file: join(outDir, "404.html"), status: 400 };
  }
  if (target.kind === "redirect") {
    res.writeHead(307, { ...headersFor(path), Location: `${target.location}${search}` });
    res.end();
    return;
  }
  const ext = extname(target.file);
  const body = readFileSync(target.file);
  const gzip =
    COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
  res.writeHead(target.status, {
    ...headersFor(path),
    "Content-Type": TYPES[ext] ?? "application/octet-stream",
    ...(gzip ? { "Content-Encoding": "gzip", Vary: "Accept-Encoding" } : {}),
  });
  res.end(gzip ? gzipSync(body, { level: 6 }) : body);
}).listen(port, "127.0.0.1", () => {
  console.log(`[serve-static] http://127.0.0.1:${port} -> out/`);
});
