/**
 * Gallery e2e — GALLERY.md §5 (interaction) and §6 (test matrix), COMPONENTS.md keyboard/ARIA.
 */
import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

const THEMES = ["instrument-light", "instrument-dark", "quest"] as const;
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

interface Watch {
  errors: string[];
  external: string[];
}

/** Collects console errors (hydration, CSP violations) and any request leaving the local server. */
async function open(page: Page, theme: string): Promise<Watch> {
  const watch: Watch = { errors: [], external: [] };
  page.on("console", (m) => {
    if (m.type() === "error" || /Refused to|Content Security Policy/i.test(m.text()))
      watch.errors.push(m.text());
  });
  page.on("pageerror", (e) => watch.errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400) watch.errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "127.0.0.1") watch.external.push(r.url());
  });
  await page.goto(`/${theme}.html`);
  await page.waitForFunction(() => document.fonts.status === "loaded");
  // Hydrated: React attaches handlers; the Switch toggles only after hydration.
  await page.waitForFunction(() => {
    const root = document.getElementById("root");
    return root !== null && Object.keys(root).some((k) => k.startsWith("__reactContainer"));
  });
  return watch;
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return results.violations.map(
    (v) =>
      `${v.id}: ${v.nodes
        .map((n) => n.target.join(" "))
        .slice(0, 5)
        .join(" | ")}`,
  );
}

for (const theme of THEMES) {
  test.describe(theme, () => {
    test("static grid: axe 0, no inline styles, no CSP/console errors, no external requests", async ({
      page,
    }) => {
      const watch = await open(page, theme);
      expect(await axe(page)).toEqual([]);
      expect(await page.locator("[style]").count()).toBe(0);
      expect(await page.locator("style").count()).toBe(0);
      expect(watch.external).toEqual([]);
      expect(watch.errors).toEqual([]);
    });

    test("dialog and sheet open states: axe 0", async ({ page }) => {
      await open(page, theme);
      for (const opener of [
        "이름 변경 대화상자 열기",
        "연결 해제 확인 열기",
        "출처 상세 시트 열기",
        "근거 보조 패널 열기",
      ]) {
        await page.getByRole("button", { name: opener }).click();
        // Measure the settled dialog, not a frame of its opening fade.
        await page.waitForFunction(() =>
          document.getAnimations().every((a) => a.playState !== "running"),
        );
        expect(await axe(page), opener).toEqual([]);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("button", { name: opener })).toBeFocused();
      }
    });

    test("reduced motion: no running animations, dialogs appear without motion", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, theme);
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      await page.getByRole("button", { name: "연결 해제 확인 열기" }).click();
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
      await page.keyboard.press("Escape");
    });

    test("focus-visible: 2px focus.ring outline with offset on keyboard focus", async ({
      page,
    }) => {
      await open(page, theme);
      await page.getByRole("button", { name: "연결하기" }).first().focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      const style = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const cs = getComputedStyle(el);
        const ring = getComputedStyle(document.documentElement)
          .getPropertyValue("--dk-color-focus-ring")
          .trim();
        const probe = document.createElement("span");
        probe.className = "dk-visually-hidden";
        document.body.append(probe);
        probe.style.color = ring; // test-only probe (not in the shipped DOM)
        const ringRgb = getComputedStyle(probe).color;
        probe.remove();
        return {
          width: cs.outlineWidth,
          offset: cs.outlineOffset,
          color: cs.outlineColor,
          ringRgb,
          style: cs.outlineStyle,
        };
      });
      expect(style).toMatchObject({ width: "2px", offset: "2px", style: "solid" });
      expect(style.color).toBe(style.ringRgb);
    });
  });
}

test.describe("keyboard (instrument-light)", () => {
  test.beforeEach(async ({ page }) => {
    await open(page, "instrument-light");
  });

  test("Switch toggles with Space and Enter, state text follows", async ({ page }) => {
    const sw = page.getByRole("switch", { name: "브리핑 알림" }).first();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await sw.focus();
    await page.keyboard.press("Space");
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(sw.locator("xpath=following-sibling::span[1]")).toHaveText("켜짐");
    await page.keyboard.press("Enter");
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("switch", { name: "브리핑 알림" }).nth(3)).toHaveAttribute(
      "aria-busy",
      "true",
    );
  });

  test("Checkbox toggles with Space; indeterminate is set after hydration", async ({ page }) => {
    const cb = page.getByRole("checkbox", { name: "알림 받기" }).first();
    await cb.focus();
    await page.keyboard.press("Space");
    await expect(cb).toBeChecked();
    expect(
      await page
        .getByRole("checkbox", { name: "모든 소스" })
        .evaluate((e) => (e as HTMLInputElement).indeterminate),
    ).toBe(true);
  });

  test("native Select changes value with the arrow keys", async ({ page }) => {
    const select = page.locator("#c-select select").nth(1);
    await expect(select).toHaveValue("old");
    await select.focus();
    await page.keyboard.press("ArrowDown");
    await expect(select).toHaveValue("source");
    await page.keyboard.press("ArrowUp");
    await expect(select).toHaveValue("old");
  });

  test("password reveal is a separate tab stop and toggles the input type", async ({ page }) => {
    const input = page.getByLabel("비밀번호", { exact: false }).first();
    await input.focus();
    await page.keyboard.press("Tab");
    const toggle = page.getByRole("button", { name: "비밀번호 보기" }).first();
    await expect(toggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(input).toHaveAttribute("type", "text");
    await expect(page.getByRole("button", { name: "비밀번호 숨기기" }).first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("alert Dialog: focus on 취소, Tab trapped, Esc closes and returns focus, submit shows loading", async ({
    page,
  }) => {
    const opener = page.getByRole("button", { name: "연결 해제 확인 열기" });
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("alertdialog", { name: "예시 캘린더 연결을 해제할까요?" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused();
    for (let i = 0; i < 5; i += 1) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    }
    await page.keyboard.press("Shift+Tab");
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await dialog.getByRole("button", { name: "연결 해제" }).click();
    await expect(dialog.getByRole("button", { name: "연결 해제" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    await expect(dialog.getByRole("button", { name: "닫기" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("default Dialog focuses the first input", async ({ page }) => {
    await page.getByRole("button", { name: "이름 변경 대화상자 열기" }).click();
    await expect(
      page.getByRole("dialog", { name: "연결 이름을 바꿀까요?" }).getByLabel("새 이름"),
    ).toBeFocused();
    await page.keyboard.press("Escape");
  });

  test("non-modal Sheet: no trap, Esc closes and returns focus", async ({ page }) => {
    const opener = page.getByRole("button", { name: "근거 보조 패널 열기" });
    await opener.click();
    const sheet = page.getByRole("complementary", { name: "근거 보조 패널" });
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((s) => s.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  test("Provenance: Enter on a marker focuses its source, Esc returns to the marker", async ({
    page,
  }) => {
    const marker = page.locator('#c-provenance a[href="#pv-d-src-2"]');
    await marker.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#pv-d-src-2")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(marker).toBeFocused();
    await expect(marker).toHaveAttribute("aria-label", "출처 2: 예시 문서함, 12월 11일 15:40");
  });

  test("Data table: sort button updates aria-sort; select-all selects every row", async ({
    page,
  }) => {
    const table = page.getByRole("region", { name: "연결된 소스 (compact, 조작 가능)" });
    const header = table.locator("th", { hasText: "소스" }).first();
    await expect(header).not.toHaveAttribute("aria-sort", /.+/);
    await header.getByRole("button").focus();
    await page.keyboard.press("Enter");
    await expect(header).toHaveAttribute("aria-sort", "ascending");
    expect(await table.locator("[aria-sort]").count()).toBe(1);
    await table.getByRole("checkbox", { name: "모든 행 선택" }).check();
    expect(await table.locator('tr[aria-selected="true"]').count()).toBe(3);
  });

  test("Access Receipt: disconnect opens an alert dialog with 취소 focused", async ({ page }) => {
    await page.locator("#c-receipt").getByRole("button", { name: "연결 해제" }).first().click();
    const dialog = page.getByRole("alertdialog", { name: "예시 캘린더 연결을 해제할까요?" }).last();
    await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused();
    await page.keyboard.press("Escape");
  });
});

test.describe("evidence screenshots (test-results/, not committed)", () => {
  for (const theme of THEMES) {
    const widths: ReadonlyArray<[number, number]> =
      theme === "quest"
        ? [[1440, 900]]
        : [
            [1440, 900],
            [390, 844],
          ];
    for (const [width, height] of widths) {
      test(`${theme} ${width}`, async ({ browser }) => {
        const context = await browser.newContext({
          viewport: { width, height },
          deviceScaleFactor: 2,
        });
        const page = await context.newPage();
        await open(page, theme);
        await page.screenshot({
          path: `test-results/screenshots/gallery-${theme}-${width}.png`,
          fullPage: true,
        });
        await context.close();
      });
    }
  }
});

// --- REVIEW-HP-017 fixes

/** Computed value of a token color in this document (resolved through a probe element). */
async function tokenColor(page: Page, cssVarName: string): Promise<string> {
  return page.evaluate((name) => {
    const probe = document.createElement("span");
    document.body.append(probe);
    probe.style.color = `var(${name})`; // CSSOM in the test only, not shipped markup
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value;
  }, cssVarName);
}

test.describe("REVIEW-HP-017", () => {
  test("M-1: at 390 px the password reveal button stays on one line inside its cell", async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await open(page, "instrument-light");
    const height = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--dk-control-height-md").trim(),
    );
    const buttons = page.locator("#c-textfield .dk-field__reveal");
    expect(await buttons.count()).toBeGreaterThan(0);
    for (const button of await buttons.all()) {
      const box = await button.boundingBox();
      const cell = await button.locator("xpath=ancestor::figure[1]").boundingBox();
      expect(box && cell).toBeTruthy();
      if (!box || !cell) continue;
      expect(`${Math.round(box.height)}px`).toBe(height);
      expect(box.x + box.width).toBeLessThanOrEqual(cell.x + cell.width);
    }
    await context.close();
  });

  test("m-4: hover — Button secondary uses bg.hover, Link standalone uses link.hover", async ({
    page,
  }) => {
    await open(page, "instrument-light");
    const button = page.locator("#c-button").getByRole("button", { name: "저장" }).nth(3); // secondary default
    await expect(button).toHaveClass(/dk-button--secondary/);
    await button.hover();
    const hoverBg = await tokenColor(page, "--dk-color-bg-hover");
    // The color transition takes duration.fast: wait for the settled value.
    await expect
      .poll(() => button.evaluate((e) => getComputedStyle(e).backgroundColor))
      .toBe(hoverBg);
    const link = page.locator("#c-link").getByRole("link", { name: "설정으로 이동" }).first();
    await link.hover();
    const linkHover = await tokenColor(page, "--dk-color-link-hover");
    await expect.poll(() => link.evaluate((e) => getComputedStyle(e).color)).toBe(linkHover);
  });

  test("m-1, m-2, m-3: request chip, type order, empty-state spacing", async ({ page }) => {
    await open(page, "instrument-light");
    const request = page.locator("#c-receipt figure").first();
    await expect(request.locator(".dk-receipt__chips")).toContainText("연결 전");
    await expect(request.locator(".dk-receipt__chips")).not.toContainText("동기화됨");
    const order = await page.locator(".g-type .g-tick").allTextContents();
    expect(order).toEqual([
      "typography.display",
      "typography.h1",
      "typography.h2",
      "typography.h3",
      "typography.h4",
      "typography.body",
      "typography.ui",
      "typography.caption",
      "typography.tick",
      "typography.data",
    ]);
    const space12 = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--dk-space-12").trim(),
    );
    const action = page.locator("#c-table .dk-table__action").first();
    expect(await action.evaluate((e) => getComputedStyle(e).marginInlineStart)).toBe(space12);
  });
});
