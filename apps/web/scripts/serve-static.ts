/**
 * Minimal static server for out/ used by the Playwright tests (local + CI only, never deployed).
 * Applies out/_headers per request path like Cloudflare would (rule order, `/*` splat, comma-joined
 * duplicates), minus HSTS and `upgrade-insecure-requests`, which do not apply to plain-http
 * localhost.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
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

function resolveFile(urlPath: string): { file: string; status: number } {
  const clean = decodeURIComponent(urlPath.split("?")[0] ?? "/");
  const candidates = [clean, `${clean}.html`, join(clean, "index.html")];
  for (const candidate of candidates) {
    const file = resolve(outDir, `.${candidate}`);
    // Path traversal guard: never serve outside out/.
    if (file !== outDir && !file.startsWith(outDir + sep)) break;
    if (existsSync(file) && statSync(file).isFile()) return { file, status: 200 };
  }
  return { file: join(outDir, "404.html"), status: 404 };
}

const rules = loadRules();

createServer((req, res) => {
  let target: { file: string; status: number };
  let path = "/";
  try {
    path = new URL(req.url ?? "/", "http://localhost").pathname;
    target = resolveFile(path);
  } catch {
    target = { file: join(outDir, "404.html"), status: 400 };
  }
  res.writeHead(target.status, {
    ...headersFor(path),
    "Content-Type": TYPES[extname(target.file)] ?? "application/octet-stream",
  });
  res.end(readFileSync(target.file));
}).listen(port, "127.0.0.1", () => {
  console.log(`[serve-static] http://127.0.0.1:${port} -> out/`);
});
