import { withSecurityHeaders } from "./security-headers.ts";

/**
 * Gateway Worker entry. Phase 0: only /healthz. No network calls, no bindings, no secrets.
 * Domain logic lives in Rust services behind this gateway (AP-002 §2.2).
 */

function json(body: unknown, status: number, extraHeaders: Record<string, string> = {}): Response {
  const headers = withSecurityHeaders({ headers: extraHeaders });
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleRequest(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname === "/healthz") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "method_not_allowed" }, 405, { Allow: "GET, HEAD" });
    }
    const res = json({ status: "ok", service: "gateway" }, 200);
    return request.method === "HEAD"
      ? new Response(null, { status: 200, headers: res.headers })
      : res;
  }

  return json({ error: "not_found" }, 404);
}

export default {
  fetch: (request: Request): Promise<Response> => handleRequest(request),
};
