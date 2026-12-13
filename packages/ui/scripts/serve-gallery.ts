/**
 * Static server for dist/gallery (local + CI tests only, never deployed). Sends the strict CSP the
 * gallery must satisfy (GALLERY.md C4): no inline style/script, no external origin.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist", "gallery");
const port = Number(process.env.PORT ?? "4175");

export const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
};

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const path = url.pathname === "/" ? "/instrument-light.html" : decodeURIComponent(url.pathname);
  const file = normalize(join(ROOT, path));
  const type = TYPES[extname(file)];
  if (!file.startsWith(ROOT + sep) || !type || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404, {
      "content-type": "text/plain; charset=utf-8",
      "content-security-policy": CSP,
    });
    res.end("not found");
    return;
  }
  res.writeHead(200, {
    "content-type": type,
    "content-security-policy": CSP,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  });
  res.end(readFileSync(file));
}).listen(port, "127.0.0.1", () => console.log(`[gallery] http://127.0.0.1:${port}/`));
