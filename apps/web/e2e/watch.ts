import type { Page } from "@playwright/test";

export interface Watch {
  consoleErrors: string[];
  externalRequests: string[];
  requests: string[];
}

/** Records console errors (incl. CSP violations), page errors and every request of a page. */
export function watch(page: Page, origin: string): Watch {
  const w: Watch = { consoleErrors: [], externalRequests: [], requests: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error") w.consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => w.consoleErrors.push(err.message));
  page.on("request", (req) => {
    const url = new URL(req.url());
    w.requests.push(req.url());
    if (url.protocol !== "data:" && url.origin !== origin) w.externalRequests.push(req.url());
  });
  return w;
}
