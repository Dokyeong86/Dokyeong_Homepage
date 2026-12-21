/**
 * One cold page load under a throttled condition (HP-035 P6). Ported from the Design tool
 * docs/design/system/tools/lcp/measure.cjs (HP-108): applied CDP throttling (network + CPU),
 * cache disabled, LCP/FCP/CLS from PerformanceObserver, transfer sizes from CDP encodedDataLength.
 * Uses the Playwright/Chromium already used by the e2e tests (no new dependency, ADR-0010 §3.2).
 */
import type { Browser } from "@playwright/test";
import { type Condition, type RunResult, type ShiftEntry, splitCls } from "./budget.ts";

interface Response {
  url: string;
  type: string;
  bytes?: number;
}

/** Bytes per second from kbit/s (Chrome DevTools presets are in kbit/s). */
export const kbpsToBytes = (kbps: number) => (kbps * 1024) / 8;

interface PageMetrics {
  fcp: number;
  lcp: { t: number; el: string } | null;
  shifts: ShiftEntry[];
  keyartDone: number | null;
}

export async function measureOnce(
  browser: Browser,
  baseURL: string,
  cond: Condition,
): Promise<RunResult> {
  const context = await browser.newContext({
    viewport: cond.viewport,
    deviceScaleFactor: cond.deviceScaleFactor,
    isMobile: cond.mobile,
    hasTouch: cond.mobile,
  });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    if (cond.network) {
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: cond.network.latencyMs,
        downloadThroughput: kbpsToBytes(cond.network.downloadKbps),
        uploadThroughput: kbpsToBytes(cond.network.uploadKbps),
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: cond.network.cpuSlowdown });
    }
    const responses = new Map<string, Response>();
    cdp.on("Network.responseReceived", (e) =>
      responses.set(e.requestId, { url: e.response.url, type: e.type }),
    );
    cdp.on("Network.loadingFinished", (e) => {
      const r = responses.get(e.requestId);
      if (r) r.bytes = e.encodedDataLength;
    });
    await page.addInitScript((exclude: string) => {
      const w = window as unknown as {
        __lcp: { t: number; el: string }[];
        __shifts: { value: number; hadRecentInput: boolean; sourcesExcluded: boolean[] }[];
      };
      w.__lcp = [];
      w.__shifts = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & {
          element?: Element;
          url?: string;
        })[]) {
          const el = e.element;
          w.__lcp.push({
            t: e.startTime,
            el: `${el?.tagName ?? "?"} ${e.url || (el?.className ?? "")}`.trim(),
          });
        }
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: { node?: Node | null }[];
        })[]) {
          w.__shifts.push({
            value: e.value,
            hadRecentInput: e.hadRecentInput,
            sourcesExcluded: (e.sources ?? []).map((s) => {
              const n = s.node;
              const el = n instanceof Element ? n : (n?.parentElement ?? null);
              return el !== null && el.closest(exclude) !== null;
            }),
          });
        }
      }).observe({ type: "layout-shift", buffered: true });
    }, cond.excludeFromCls);

    await page.goto(new URL(cond.path, baseURL).toString(), {
      waitUntil: "load",
      timeout: 120_000,
    });
    await page.waitForTimeout(cond.settleMs);
    const m = await page.evaluate((): PageMetrics => {
      const w = window as unknown as {
        __lcp: { t: number; el: string }[];
        __shifts: ShiftEntry[];
      };
      const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? NaN;
      const keyart = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).find(
        (r) => /keyart/.test(r.name),
      );
      return {
        fcp,
        lcp: w.__lcp.at(-1) ?? null,
        shifts: w.__shifts,
        keyartDone: keyart ? keyart.responseEnd : null,
      };
    });
    const done = [...responses.values()].filter((r) => r.bytes !== undefined);
    const sum = (f: (r: Response) => boolean) =>
      done.filter(f).reduce((a, r) => a + (r.bytes ?? 0), 0);
    const { cls, excluded } = splitCls(m.shifts);
    return {
      lcpMs: m.lcp?.t ?? NaN,
      fcpMs: m.fcp,
      cls,
      clsExcluded: excluded,
      lcpElement: m.lcp?.el ?? "",
      bytes: {
        total: sum(() => true),
        js: sum((r) => r.type === "Script"),
        css: sum((r) => r.type === "Stylesheet"),
        font: sum((r) => r.type === "Font"),
        image: sum((r) => r.type === "Image"),
        document: sum((r) => r.type === "Document"),
      },
      fonts: done
        .filter((r) => r.type === "Font")
        .map((r) => ({ url: r.url, bytes: r.bytes ?? 0 })),
      requests: done.length,
      keyartDoneMs: m.keyartDone,
    };
  } finally {
    await context.close();
  }
}
