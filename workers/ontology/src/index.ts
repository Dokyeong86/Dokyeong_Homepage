/**
 * Ontology Worker — TypeScript shell around `ontology-wasm` (ADR-0011 §2.1 R3, DEV-POC-LOCAL-02).
 * L0: the Wasm module is imported as a compiled module and instantiated synchronously at module
 * load (`--target web` + `initSync`, L0-4): no top-level await, no fetch of the .wasm.
 *
 * Routes (PoC):
 *   GET  /golden            → ontology-wasm golden_check()
 *   POST /plan?owner=<uuid> → plan_events(owner, body)   (body = JSON array of events)
 */
import wasm from "../generated/ontology_bg.wasm";
import { golden_check, initSync, plan_events } from "../generated/ontology.js";

initSync({ module: wasm });

const json = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "application/json" } });

/** Wasm results are JSON strings; `{"error":…}` at the top level means the input was rejected. */
const statusOf = (body: string) => (body.startsWith('{"error"') ? 400 : 200);

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/golden") {
      const body = golden_check();
      return json(body, statusOf(body));
    }
    if (request.method === "POST" && url.pathname === "/plan") {
      const body = plan_events(url.searchParams.get("owner") ?? "", await request.text());
      return json(body, statusOf(body));
    }
    return json('{"error":{"code":"not_found","message":"no such route"}}', 404);
  },
};
