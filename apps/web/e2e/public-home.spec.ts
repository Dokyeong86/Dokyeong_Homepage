import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCsp } from "../scripts/headers.ts";
import { INSTRUMENT_ROUTES, QUEST_ROUTES, ROUTES, expectedToggle } from "./routes.ts";
import { watch } from "./watch.ts";

const ORIGIN = "http://127.0.0.1:4173";

test("the export contains the SPEC-001 routes", () => {
  for (const route of [
    "/",
    "/character",
    "/party",
    "/quests",
    "/cv",
    "/contact",
    "/credits",
    "/login",
  ]) {
    expect(ROUTES).toContain(route);
  }
  expect(ROUTES.some((r) => r.startsWith("/quests/"))).toBe(true);
  expect(ROUTES.some((r) => r.startsWith("/cv/work/"))).toBe(true);
});

for (const route of ROUTES) {
  test.describe(`route ${route}`, () => {
    test("renders under its CSP: 200, one h1, no inline style, 0 console errors/CSP violations, 0 external requests", async ({
      page,
    }) => {
      const w = watch(page, ORIGIN);
      const response = await page.goto(route, { waitUntil: "networkidle" });
      expect(response?.status()).toBe(200);
      const csp = response?.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).not.toMatch(/unsafe-inline|unsafe-eval/);
      expect(response?.headers()["x-content-type-options"]).toBe("nosniff");
      expect(response?.headers()["referrer-policy"]).toBeTruthy();
      expect(response?.headers()["permissions-policy"]).toBeTruthy();
      await expect(page.locator("html")).toHaveAttribute("lang", "ko");
      await expect(page.locator("h1")).toHaveCount(1);
      // AC-152: no inline style attributes in our markup, even after hydration. (Next's runtime
      // route announcer is styled through CSSOM, which CSP does not govern and out/ never contains.)
      const styled = await page
        .locator("[style]")
        .evaluateAll((els) =>
          els
            .filter(
              (e) => !e.closest("next-route-announcer") && e.id !== "__next-route-announcer__",
            )
            .map((e) => e.outerHTML.slice(0, 80)),
        );
      expect(styled).toEqual([]);
      expect(w.consoleErrors, "console errors (incl. CSP violations)").toEqual([]);
      expect(w.externalRequests, "requests to other origins (AC-150)").toEqual([]);
    });

    test("quick-view toggle in the header, focused within 3 Tabs (AC-001, AC-002, AC-143)", async ({
      page,
    }) => {
      await page.goto(route);
      await page.keyboard.press("Tab");
      await expect(page.locator(":focus")).toHaveText("본문 바로가기");
      const toggle = page.locator("header [data-quickview]");
      await expect(toggle).toHaveCount(1);
      await expect(toggle).toHaveAttribute("href", expectedToggle(route));
      let reached = false;
      for (let i = 1; i < 3 && !reached; i += 1) {
        await page.keyboard.press("Tab");
        reached = await toggle.evaluate((el) => el === document.activeElement);
      }
      expect(reached, "toggle focused within 3 Tab presses").toBe(true);
    });

    test("the quick view is one click away (S1) and Contact is the first footer link (AC-091)", async ({
      page,
    }) => {
      await page.goto(route);
      await expect(page.locator("footer nav a").first()).toHaveAttribute("href", "/contact");
      if (route === "/cv") return;
      // Quest pages: the toggle (→ /cv, /cv#…, /cv/work/…); Instrument pages: the logo (→ /cv).
      await page.locator('header a[href^="/cv"]').first().click();
      await expect(page).toHaveURL(/\/cv(\/work\/[a-z0-9-]+)?(#.*)?$/);
    });

    test("no horizontal scroll at 320 CSS px (AC-144)", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(route);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test("axe-core: no serious or critical violations (AC-140)", async ({ page }) => {
      await page.goto(route, { waitUntil: "networkidle" });
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      const serious = results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      expect(serious).toEqual([]);
    });
  });
}

test("unknown paths return the 404 page with a CSP and links home and to /cv", async ({ page }) => {
  const w = watch(page, ORIGIN);
  const failedSubresources: string[] = [];
  page.on("response", (res) => {
    if (res.status() >= 400 && !res.url().endsWith("/does-not-exist"))
      failedSubresources.push(res.url());
  });
  const response = await page.goto("/does-not-exist", { waitUntil: "networkidle" });
  expect(response?.status()).toBe(404);
  // M1 default deny: the unmatched path gets the 404 page's policy as a header (one policy).
  const csp = response?.headers()["content-security-policy"] ?? "";
  expect(csp.split("default-src").length).toBe(2);
  expect(csp).toContain("frame-ancestors 'none'");
  await expect(page.locator("h1")).toHaveText("길을 잃었습니다");
  await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveCount(1);
  await expect(page.locator("header [data-quickview]")).toHaveAttribute("href", "/cv");
  await expect(page.locator('main a[href="/"]')).toHaveCount(1);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
  // The only expected console error is Chrome reporting the document's own 404 status.
  expect(w.consoleErrors.filter((e) => !/status of 404/.test(e))).toEqual([]);
  expect(failedSubresources).toEqual([]);
  expect(w.externalRequests).toEqual([]);
});

test.describe("title screen /", () => {
  test("first viewport shows name, class, affiliation, tagline and a contact link as text (AC-010)", async ({
    page,
  }) => {
    for (const size of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await page.goto("/");
      for (const selector of [".title-name", ".title-meta", ".title-tagline", ".title-contact a"]) {
        const box = await page.locator(selector).first().boundingBox();
        expect(box, `${selector} rendered`).not.toBeNull();
        expect(
          (box?.y ?? 0) + (box?.height ?? 0),
          `${selector} inside ${size.width}x${size.height}`,
        ).toBeLessThanOrEqual(size.height);
      }
    }
  });

  test("menu: nav[aria-label=메인 메뉴] > ul > li > a, 4 real links, no role=menu, no inputs (AC-011, AC-015)", async ({
    page,
  }) => {
    await page.goto("/");
    const links = page.locator('nav[aria-label="메인 메뉴"] > ul > li > a');
    await expect(links).toHaveCount(4);
    expect(await links.evaluateAll((els) => els.map((e) => e.getAttribute("href")))).toEqual([
      "/login",
      "/login",
      "/character",
      "/cv",
    ]);
    await expect(page.locator('[role="menu"], [role="menuitem"], form, input')).toHaveCount(0);
  });

  test("menu keyboard: Enter on body focuses item 1, ↑/↓ wrap, Home/End, Enter opens (AC-012, AC-014)", async ({
    page,
  }) => {
    await page.goto("/");
    const links = page.locator('nav[aria-label="메인 메뉴"] a');
    const focusedIndex = () =>
      links.evaluateAll((els) => els.findIndex((e) => e === document.activeElement));
    await page.keyboard.press("Enter");
    expect(await focusedIndex()).toBe(0);
    await page.keyboard.press("ArrowUp");
    expect(await focusedIndex()).toBe(3);
    await page.keyboard.press("ArrowDown");
    expect(await focusedIndex()).toBe(0);
    await page.keyboard.press("ArrowDown");
    expect(await focusedIndex()).toBe(1);
    await page.keyboard.press("End");
    expect(await focusedIndex()).toBe(3);
    await page.keyboard.press("Home");
    expect(await focusedIndex()).toBe(0);
    // Tab keeps its default behaviour inside the menu.
    await page.keyboard.press("Tab");
    expect(await focusedIndex()).toBe(1);
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/cv$/);
  });

  test("arrow keys outside the menu are not intercepted; Enter on another link is not hijacked", async ({
    page,
  }) => {
    await page.goto("/");
    const toggle = page.locator(".quickview-toggle");
    await toggle.focus();
    await page.keyboard.press("ArrowDown");
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/cv$/);
  });

  test("HUD: text progress without %, bar aria-hidden, PARTY = agents + 1, LAST SAVE <time>, credit (AC-020~022)", async ({
    page,
  }) => {
    await page.goto("/");
    const hud = page.locator('aside[aria-label="플레이어 정보"]');
    await expect(hud.locator("[data-hud-progress]")).toHaveText(/^Phase \d+ \/ \d+ · .+/);
    await expect(hud).not.toContainText("%");
    await expect(hud.locator(".hud__bar")).toHaveAttribute("aria-hidden", "true");
    await expect(hud.locator("[data-hud-party]")).toHaveText("Party 5");
    await expect(hud.locator("time")).toHaveAttribute(
      "datetime",
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\+09:00$/,
    );
    await expect(hud.locator('a[href^="/credits"]')).toBeVisible();
    await expect(hud).toContainText("「별이 빛나는 밤」(1889) 생성형 오마주");
  });

  test("LCP key art: <picture> AVIF→WebP, width/height, fetchpriority=high, preloaded per media (≤ 1920w); first-screen otter eager + high (AC-123, HP-035 P3-P5)", async ({
    page,
  }) => {
    await page.goto("/");
    const keyart = page.locator(".title-screen__keyart img");
    await expect(keyart).toHaveAttribute("fetchpriority", "high");
    await expect(keyart).toHaveAttribute("width", "2560");
    await expect(keyart).toHaveAttribute("height", "1440");
    await expect(page.locator(".title-screen__keyart source").first()).toHaveAttribute(
      "type",
      "image/avif",
    );
    await expect(page.locator(".title-avatar img")).toHaveAttribute("loading", "eager");
    // HP-035 P4 (supersedes F-10 `low`): the otter is Chromium's LCP element on the title screen.
    await expect(page.locator(".title-avatar img")).toHaveAttribute("fetchpriority", "high");
    // P3: one AVIF preload per art-direction branch; P5: nothing above 1920w is offered.
    const preloads = page.locator('head link[rel="preload"][as="image"]');
    await expect(preloads).toHaveCount(2);
    for (const i of [0, 1]) {
      await expect(preloads.nth(i)).toHaveAttribute("type", "image/avif");
      await expect(preloads.nth(i)).toHaveAttribute("media", /orientation: portrait/);
    }
    const srcsets = await page
      .locator(".title-screen__keyart source")
      .evaluateAll((els) => els.map((e) => e.getAttribute("srcset") ?? ""));
    for (const s of srcsets) expect(s).not.toMatch(/2560w/);
  });

  test("desktop first screen: the otter is visible and the key art stays the LCP element", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator(".title-avatar img")).toBeInViewport();
    // Read the LCP entries once both images are decoded and painted (the last entry wins).
    for (const selector of [".title-screen__keyart img", ".title-avatar img"]) {
      await page.locator(selector).evaluate((img) => (img as HTMLImageElement).decode());
    }
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    const lcp = await page.evaluate(
      () =>
        new Promise<string>((resolve) => {
          new PerformanceObserver((list) => {
            const last = list.getEntries().at(-1) as PerformanceEntry & { element?: Element };
            resolve(last?.element?.closest("picture")?.className ?? last?.element?.tagName ?? "");
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    );
    expect(lcp).toContain("title-screen__keyart");
  });

  test("portrait key art on narrow portrait screens (art direction)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });
    const src = await page
      .locator(".title-screen__keyart img")
      .evaluate((img) => (img as HTMLImageElement).currentSrc);
    expect(src).toContain("keyart-portrait");
  });

  test("reduced motion: every decorative animation is off, final states shown (AC-030)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const names = await page.evaluate(() =>
      [...document.querySelectorAll("*")]
        .map((el) => getComputedStyle(el).animationName)
        .filter((n) => n !== "none"),
    );
    expect(names).toEqual([]);
    await expect(page.locator(".dust").first()).toBeHidden();
    await expect(page.locator(".hud__seg--active")).toHaveCSS("transform", "none");
    await expect(page.locator(".star").first()).toHaveCSS("opacity", "1");
    await expect(page.locator(".motion-toggle")).toHaveAttribute("aria-pressed", "true");
  });

  test("motion toggle pauses loops, keyboard operable, remembered in one localStorage key, no cookies (AC-031, AC-153)", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    const star = page.locator(".star").first();
    await expect(star).toHaveCSS("animation-play-state", "running");
    const toggle = page.locator(".motion-toggle");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    // F-12: the label and the pause glyph never change; the state is aria-pressed (+ gold border).
    await expect(toggle).toHaveText("❚❚배경 모션 끄기");
    await expect(toggle).toHaveAccessibleName("배경 모션 끄기");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveText("❚❚배경 모션 끄기");
    await expect(star).toHaveCSS("animation-play-state", "paused");
    await expect(page.locator(".title-avatar img")).toHaveCSS("animation-play-state", "paused");
    expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(["dk-motion"]);
    await page.reload();
    await expect(page.locator(".motion-toggle")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".star").first()).toHaveCSS("animation-play-state", "paused");
    await page.locator(".motion-toggle").focus();
    await page.keyboard.press("Space");
    await expect(page.locator(".star").first()).toHaveCSS("animation-play-state", "running");
    expect(await context.cookies()).toEqual([]);
  });

  test("caret blinks 1 s × 5 then stays visible (AC-031)", async ({ page }) => {
    await page.goto("/");
    const caret = page.locator(".caret");
    await expect(caret).toHaveCSS("animation-iteration-count", "5");
    await expect(caret).toHaveCSS("animation-duration", "1s");
  });

  test("JSON-LD Person is present (AC-133)", async ({ page }) => {
    await page.goto("/");
    const json = await page.locator('script[type="application/ld+json"]').textContent();
    expect(JSON.parse(json ?? "{}")["@type"]).toBe("Person");
  });
});

test.describe("party tabs /party (AC-050, AC-052, AC-054)", () => {
  test("WAI-ARIA tabs: roving tabindex, ←/→ wrap, Home/End, panel labelled by tab", async ({
    page,
  }) => {
    await page.goto("/party");
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveCount(4);
    await expect(page.getByRole("tablist")).toHaveAttribute("aria-label", "AI 에이전트 선택");
    await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
    expect(await tabs.evaluateAll((els) => els.map((e) => e.getAttribute("tabindex")))).toEqual([
      "0",
      "-1",
      "-1",
      "-1",
    ]);
    await expect(page.getByRole("tabpanel")).toHaveCount(1);
    await tabs.nth(0).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.nth(3)).toBeFocused();
    await expect(tabs.nth(3)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(tabs.nth(3)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(tabs.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
    const panel = page.getByRole("tabpanel");
    await expect(panel).toHaveAttribute(
      "aria-labelledby",
      (await tabs.nth(1).getAttribute("id")) ?? "",
    );
    await expect(panel).toContainText("Builder");
    await expect(tabs.nth(1)).toContainText("선택됨");
    await page.keyboard.press("Tab");
    await expect(panel).toBeFocused();
  });

  test("agent images carry the AI character label and the alt format", async ({ page }) => {
    await page.goto("/party");
    const tabs = page.getByRole("tab");
    for (let i = 0; i < 4; i += 1) await expect(tabs.nth(i)).toContainText("AI 에이전트 캐릭터");
    await expect(tabs.nth(0).locator("img")).toHaveAttribute("alt", "Scribe — 3D 부엉이 캐릭터");
  });
});

test.describe("without JavaScript (AC-004, AC-016, AC-043, AC-051)", () => {
  test.use({ javaScriptEnabled: false });

  test("title menu links work and core text is in the HTML", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator(".title-tagline")).not.toBeEmpty();
    await page.locator('nav[aria-label="메인 메뉴"] a', { hasText: "Character" }).click();
    await expect(page).toHaveURL(/\/character$/);
    await expect(page.locator(".skill").first()).toBeVisible();
  });

  test("party shows all 4 agents with Class, role, Abilities and Passive", async ({ page }) => {
    await page.goto("/party");
    await expect(page.getByRole("tab")).toHaveCount(0);
    await expect(page.locator(".party__item")).toHaveCount(4);
    for (const name of ["Scribe", "Builder", "Smith", "Painter"]) {
      await expect(page.locator(".party")).toContainText(name);
    }
    await expect(page.locator(".party .agent")).toHaveCount(4);
    await expect(page.locator(".party .agent dt", { hasText: "Passive" })).toHaveCount(4);
  });

  test("skill evidence opens without JS (<details>)", async ({ page }) => {
    await page.goto("/character");
    const details = page.locator(".skill--unlocked details").first();
    await details.locator("summary").click();
    await expect(details.locator('a[href^="/quests/"]').first()).toBeVisible();
  });
});

test("character: UNLOCKED shows evidence count, LOCKED is text-only, stable anchors (AC-043/044/047)", async ({
  page,
}) => {
  await page.goto("/character");
  await expect(page.locator(".skill--unlocked .skill__state").first()).toHaveText(
    /^Unlocked · 근거 \d+$/,
  );
  const locked = page.locator(".skill--locked").first();
  await expect(locked.locator(".skill__state")).toHaveText("Locked · 근거 대기");
  await expect(locked.locator("a, button, details, [tabindex]")).toHaveCount(0);
  expect(
    await page
      .locator(".skill")
      .evaluateAll((els) => els.every((e) => /^skill-[a-z0-9-]+$/.test(e.id))),
  ).toBe(true);
});

test("quest detail links its skills to /character#skill-{id} (AC-063)", async ({ page }) => {
  const route = ROUTES.find((r) => r.startsWith("/quests/")) ?? "/quests";
  await page.goto(route);
  const link = page.locator('main a[href^="/character#skill-"]').first();
  const href = (await link.getAttribute("href")) ?? "";
  await link.click();
  await expect(page.locator(href.slice("/character".length))).toHaveCount(1);
});

test.describe("quick view /cv (AC-070, AC-072, AC-073)", () => {
  test("anchors #skills #work #building #contact exist; Quest pages link to them", async ({
    page,
  }) => {
    await page.goto("/cv");
    for (const id of ["skills", "work", "building", "contact"]) {
      await expect(page.locator(`#${id}`)).toHaveCount(1);
    }
    await page.goto("/character");
    await page.locator("header [data-quickview]").click();
    await expect(page).toHaveURL(/\/cv#skills$/);
  });

  test("first viewport: name, role, tagline, contact path and a link to the cases", async ({
    page,
  }) => {
    for (const size of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(size);
      await page.goto("/cv");
      for (const selector of [
        "#cv-name",
        ".i-role",
        ".i-lead",
        '.i-actions a[href="#work"]',
        '.i-actions a[href="#contact"]',
      ]) {
        const box = await page.locator(selector).first().boundingBox();
        expect(
          (box?.y ?? Number.POSITIVE_INFINITY) + (box?.height ?? 0),
          `${selector} in ${size.width}x${size.height} first viewport`,
        ).toBeLessThanOrEqual(size.height);
      }
    }
  });

  test("Instrument pages request no Quest-only assets (key art, characters, Barlow Condensed)", async ({
    page,
  }) => {
    for (const route of INSTRUMENT_ROUTES) {
      const w = watch(page, ORIGIN);
      await page.goto(route, { waitUntil: "networkidle" });
      expect(
        w.requests.filter((u) => /\/assets\/quest\/|barlow|dk-display/i.test(u)),
        route,
      ).toEqual([]);
      page.removeAllListeners();
    }
  });
});

test("Quest pages are themed quest; Instrument follows the OS color scheme (AC-145)", async ({
  page,
}) => {
  for (const route of QUEST_ROUTES) {
    await page.goto(route);
    await expect(page.locator(".theme-root")).toHaveAttribute("data-theme", "quest");
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/cv");
  await expect(page.locator(".theme-root")).toHaveAttribute("data-theme", "instrument");
  const dark = await page
    .locator(".theme-root")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.emulateMedia({ colorScheme: "light" });
  const light = await page
    .locator(".theme-root")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(dark).not.toBe(light);
});

test("sticky header stays visible and scroll-padding clears it (AC-003)", async ({ page }) => {
  await page.goto("/quests");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".q-header")).toBeInViewport();
  const header = await page.locator(".q-header").boundingBox();
  const padding = await page.evaluate(() =>
    parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
  );
  expect(padding).toBeGreaterThanOrEqual(header?.height ?? Number.POSITIVE_INFINITY);
});

test("/login is a static noindex page without inputs (AC-095)", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator("input, form, textarea, select")).toHaveCount(0);
  await expect(page.locator('main a[href="/cv"]')).toHaveCount(1);
  await expect(page.locator('main a[href="/contact"]')).toHaveCount(1);
});

test.describe("Cloudflare html_handling + _headers on non-canonical and unknown paths (REVIEW-HP-103a m2, M1)", () => {
  const notFoundCsp = buildCsp([readFileSync(join(process.cwd(), "out", "404.html"), "utf8")])
    // serve-static drops the header-only directive on plain-http localhost.
    .replace(/;\s*upgrade-insecure-requests/, "");

  for (const [from, to] of [
    ["/party.html", "/party"],
    ["/party/", "/party"],
    ["/index.html", "/"],
    ["/quests/", "/quests"],
    ["/cv.html?x=1", "/cv?x=1"],
  ] as const) {
    test(`${from} redirects (307) to ${to}`, async ({ request }) => {
      const res = await request.get(from, { maxRedirects: 0 });
      expect(res.status()).toBe(307);
      expect(res.headers()["location"]).toBe(to);
    });
  }

  test("following a non-canonical URL ends on the route with its own single CSP", async ({
    page,
  }) => {
    const w = watch(page, ORIGIN);
    const response = await page.goto("/party.html", { waitUntil: "networkidle" });
    expect(new URL(page.url()).pathname).toBe("/party");
    expect(response?.status()).toBe(200);
    const csp = response?.headers()["content-security-policy"] ?? "";
    expect(csp.split("default-src").length).toBe(2);
    expect(csp).not.toBe(notFoundCsp);
    expect(w.consoleErrors).toEqual([]);
  });

  for (const path of [
    "/does-not-exist",
    "/PARTY",
    "/quests/unknown",
    "/_headers",
    "/party.html/x",
  ]) {
    test(`${path} → 404.html with the /* (404) CSP header`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(404);
      expect(res.headers()["content-security-policy"]).toBe(notFoundCsp);
      expect(await res.text()).toContain("길을 잃었습니다");
    });
  }

  test("non-HTML documents get the default-deny CSP; hashed build assets are immutable (n1)", async ({
    request,
  }) => {
    const icon = await request.get("/icon.svg");
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-security-policy"]).toBe(notFoundCsp);
    const html = await (await request.get("/")).text();
    const chunk = /src="(\/_next\/static\/[^"]+\.js)"/.exec(html)?.[1] ?? "";
    const asset = await request.get(chunk);
    expect(asset.status()).toBe(200);
    expect(asset.headers()["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect((await request.get("/")).headers()["cache-control"]).toBeUndefined();
  });

  test("preview build: X-Robots-Tag noindex on every response (ADR-0007 §3.4 G3)", async ({
    request,
  }) => {
    for (const path of ["/", "/cv", "/does-not-exist", "/icon.svg"]) {
      expect((await request.get(path)).headers()["x-robots-tag"], path).toBe("noindex, nofollow");
    }
  });
});

test("release guard rejects this (preview) export, independent of DK_CONTENT_MODE (G2)", () => {
  for (const mode of ["production", "preview"]) {
    const run = spawnSync(process.execPath, ["scripts/check-release-output.ts", "out"], {
      env: { ...process.env, DK_CONTENT_MODE: mode },
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    for (const marker of ["data-preview-band", "{{TBD", "noindex", "Disallow: /", "X-Robots-Tag"]) {
      expect(run.stderr, marker).toContain(marker);
    }
  }
});

test("fonts: site subsets self-hosted; / loads only /fonts/ files, no safety-net subsets (font-src 'self', AC-124, FONT-LOADING A1/A2)", async ({
  page,
}) => {
  const fonts: { url: string; bytes: number }[] = [];
  page.on("response", async (res) => {
    if (res.request().resourceType() !== "font") return;
    fonts.push({ url: res.url(), bytes: (await res.body()).length });
  });
  const w = watch(page, ORIGIN);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  expect(w.externalRequests).toEqual([]);
  const paths = fonts.map((f) => new URL(f.url).pathname);
  expect(
    paths.filter((p) => !p.startsWith("/fonts/")),
    "safety-net Pretendard subsets",
  ).toEqual([]);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.length).toBeLessThanOrEqual(4);
  expect(await page.evaluate(() => document.fonts.check("16px 'DK Sans Site'", "가"))).toBe(true);
  const total = fonts.reduce((n, f) => n + f.bytes, 0);
  console.log(
    `[fonts] / at 1440x900: ${fonts.length} files, ${(total / 1024).toFixed(1)} KB total`,
  );
  expect(total, "first-screen fonts ≤ 150 KB (ADR-0010 §3.1)").toBeLessThanOrEqual(150 * 1024);
});

test.describe("touch (coarse pointer): targets ≥ 44px, header stays clear of focus (F-09, AC-003)", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const width of [320, 390]) {
    for (const route of ["/", "/cv"]) {
      test(`${route} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(route);
        expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
        const selectors =
          route === "/"
            ? [".q-logo", ".quickview-toggle", ".q-login", ".q-nav a", ".q-footer ul a", ".q-more"]
            : [".i-logo", ".i-gamelink", ".i-nav a", ".i-footer ul a"];
        for (const selector of selectors) {
          const heights = await page
            .locator(selector)
            .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
          expect(heights.length, selector).toBeGreaterThan(0);
          for (const h of heights) expect(h, selector).toBeGreaterThanOrEqual(44);
        }
        if (route === "/") {
          const motion = page.locator(".motion-toggle");
          await expect(motion).toBeVisible();
          expect((await motion.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
        }
        const header = await page.locator("header").first().boundingBox();
        const padding = await page.evaluate(() =>
          parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop),
        );
        expect(padding).toBeGreaterThanOrEqual(header?.height ?? Number.POSITIVE_INFINITY);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  }
});

test("320px nav: a fade cue marks the overflow; scrolled to the end or focused, no item is under it (F-11)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/character");
  const nav = page.locator(".q-nav");
  const state = () =>
    nav.evaluate((el) => {
      const ul = el.querySelector("ul") as HTMLElement;
      const after = getComputedStyle(el, "::after");
      const links = [...el.querySelectorAll("a")].map((a) => a.getBoundingClientRect());
      return {
        overflows: ul.scrollWidth > ul.clientWidth,
        fade: after.backgroundImage.includes("linear-gradient") && after.opacity === "1",
        fadeLeft: el.getBoundingClientRect().right - parseFloat(after.width),
        navRight: el.getBoundingClientRect().right,
        last: links.at(-1),
      };
    });
  const initial = await state();
  expect(initial.overflows, "the 320px row overflows (otherwise no cue is needed)").toBe(true);
  expect(initial.fade).toBe(true);
  await nav.evaluate((el) => {
    const ul = el.querySelector("ul") as HTMLElement;
    ul.scrollLeft = ul.scrollWidth;
  });
  const end = await state();
  expect(end.last?.right ?? Infinity).toBeLessThanOrEqual(end.fadeLeft + 0.5);
  await nav.evaluate((el) => {
    (el.querySelector("ul") as HTMLElement).scrollLeft = 0;
  });
  await page.locator(".q-nav a").last().focus();
  const focused = await state();
  expect(focused.fade, "fade hidden while the nav has focus").toBe(false);
  const visible = focused.navRight - (focused.last?.left ?? Infinity);
  expect(visible, "focused item at least 32px visible").toBeGreaterThanOrEqual(32);
});

test("mixed Latin labels are marked lang=en (F-01, WCAG 3.1.2)", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".title-meta [lang=en]", { hasText: "Avatar" })).toHaveCount(1);
  await expect(page.locator(".chapter [lang=en]", { hasText: "Chapter 01" })).toHaveCount(1);
  await expect(page.locator("[data-hud-progress]")).toHaveAttribute("lang", "en");
  await expect(page.locator(".q-roster__name [lang=en]", { hasText: "Dokyeong" })).toHaveCount(1);
  await page.goto("/character");
  await expect(page.locator(".skill__state [lang=en]").first()).toHaveText(/^(Unlocked|Locked)$/);
  await page.goto("/party");
  await expect(page.locator(".agent dt [lang=en]", { hasText: "Passive" }).first()).toBeAttached();
  await expect(page.locator(".owner-card .party-card__name [lang=en]")).toHaveText("Dokyeong");
  await page.goto("/quests");
  const cleared = page.locator(".q-eyebrow [lang=en]", { hasText: /^Cleared$/ });
  const sideQuest = page.locator(".q-eyebrow [lang=en]", { hasText: /^Side quest$/ });
  expect((await cleared.count()) + (await sideQuest.count())).toBeGreaterThan(0);
});

test("/credits: the four agent characters have distinct titles (F-15)", async ({ page }) => {
  await page.goto("/credits");
  const titles = await page
    .locator(".i-credits h3", { hasText: "AI 에이전트 캐릭터" })
    .allTextContents();
  expect(titles).toHaveLength(4);
  expect(new Set(titles).size).toBe(4);
  expect(titles).toContain("Scribe · PM 에이전트(부엉이) — AI 에이전트 캐릭터");
  await expect(page.locator(".i-credits h3", { hasText: "Pretendard" })).toHaveCount(1);
});
