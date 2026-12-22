import type { Locator, Page } from "@playwright/test";
import { displaySettingsButton, expect, mapSurface, openPlanner, setMode, test } from "../support/fixtures.js";

type Region = "header" | "tree" | "map" | "details" | "other";

const activeRegion = (page: Page) =>
  page.evaluate((): { region: Region; outline: string; label: string } => {
    const el = document.activeElement as HTMLElement | null;
    const region: Region = !el
      ? "other"
      : el.closest(".zwp-header")
        ? "header"
        : el.closest(".zwp-left")
          ? "tree"
          : el.closest(".zwp-stage")
            ? "map"
            : el.closest(".zwp-details")
              ? "details"
              : "other";
    const style = el ? getComputedStyle(el) : null;
    return {
      region,
      outline: style ? `${style.outlineStyle} ${style.outlineWidth}` : "",
      label: el ? (el.getAttribute("aria-label") ?? el.className ?? el.tagName) : "",
    };
  });

async function expectFocusRing(page: Page) {
  const { outline, label } = await activeRegion(page);
  expect(outline.startsWith("none"), `focus ring on ${label}`).toBe(false);
  expect(outline.endsWith(" 0px"), `focus ring width on ${label}`).toBe(false);
}

// State 15: keyboard reachability, visible focus and Escape handling.
test("Tab reaches the tree, the map and the details with a visible focus ring", async ({ page }) => {
  await openPlanner(page);
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  const firstSeen = new Map<Region, number>();
  for (let i = 0; i < 120 && firstSeen.size < 4; i++) {
    await page.keyboard.press("Tab");
    const { region } = await activeRegion(page);
    if (region !== "other" && !firstSeen.has(region)) {
      firstSeen.set(region, i);
      await expectFocusRing(page);
    }
  }
  expect([...firstSeen.keys()]).toEqual(["header", "tree", "map", "details"]);
});

test("tree, map surface and dock buttons show a focus ring when focused by keyboard", async ({ page }) => {
  await openPlanner(page);
  for (const target of [
    page.locator('.zwp-tree__entry[data-tree-entry="products"]'),
    mapSurface(page),
    page.locator(".zwp-details__dock--float"),
    page.locator(".zwp-zoom__scale"),
  ]) {
    await target.focus();
    // Re-focus with the keyboard so :focus-visible applies.
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await expectFocusRing(page);
  }
});

async function expectEscapeRestoresFocus(page: Page, opener: Locator, dialog: Locator) {
  await opener.focus();
  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.matches(":modal"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
}

test("Escape closes each modal and returns focus to its opener", async ({ page }) => {
  await openPlanner(page);
  await expectEscapeRestoresFocus(page, page.getByRole("button", { name: "データ" }), page.locator("dialog.zwp-data"));
  await expectEscapeRestoresFocus(page, page.getByRole("button", { name: "ユーザー設定" }), page.locator("dialog.zwp-prefs"));
  await setMode(page, "edit");
  await expectEscapeRestoresFocus(
    page,
    page.getByRole("button", { name: "ページのアイコンを変更" }),
    page.locator("dialog.zwp-icon-picker"),
  );
  await expectEscapeRestoresFocus(page, page.getByRole("button", { name: "プロパティ設定" }), page.locator("dialog.zwp-fields"));

  // The display settings popover closes on Escape and returns focus to its toggle.
  const prefs = displaySettingsButton(page);
  await prefs.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "表示設定" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "表示設定" })).toBeHidden();
  await expect(prefs).toBeFocused();
});

test("tree keyboard navigation selects pages and folds branches", async ({ page }) => {
  await openPlanner(page);
  await page.locator('.zwp-tree__entry[data-tree-entry="home"]').focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.locator(".zwp-details__title h1")).toHaveText("商品一覧");
  const fold = page.locator('.zwp-tree__row[data-tree-id="products"] .zwp-tree__fold');
  await page.keyboard.press("ArrowLeft");
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("ArrowRight");
  await expect(fold).toHaveAttribute("aria-expanded", "true");
});
