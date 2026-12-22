import type { Page } from "@playwright/test";
import { details, detailsTitle, expect, mapNode, openPlanner, test, treeEntry } from "../support/fixtures.js";

const treeRow = (page: Page, id: string) => page.locator(`.zwp-tree__row[data-tree-id="${id}"]`);
const focusButton = (page: Page, id: string) => treeRow(page, id).locator(".zwp-tree__focus");
const broadenButton = (page: Page) => page.getByRole("button", { name: "ツリーを広げる" });
const entryIds = (page: Page) =>
  page.locator(".zwp-tree__entry").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.treeEntry));

interface ConnectorStyle {
  id: string;
  guide: string;
  elbow: string;
  last: boolean;
  guideHeight: number;
  rowHeight: number;
}

async function connectorStyles(page: Page): Promise<{ items: ConnectorStyle[]; branchBorders: string[] }> {
  return page.locator(".zwp-tree__list").evaluate((list) => {
    const items = [...list.querySelectorAll<HTMLElement>(".zwp-tree__branch > .zwp-tree__item")].map((item) => {
      const before = getComputedStyle(item, "::before");
      const after = getComputedStyle(item, "::after");
      return {
        id: item.querySelector<HTMLElement>(".zwp-tree__row")!.dataset.treeId!,
        guide: `${before.borderLeftStyle} ${before.borderLeftWidth}`,
        elbow: `${after.borderTopStyle} ${after.borderTopWidth}`,
        last: item === item.parentElement!.lastElementChild,
        guideHeight: parseFloat(before.height),
        rowHeight: item.querySelector(".zwp-tree__row")!.getBoundingClientRect().height,
      };
    });
    const branchBorders = [...list.querySelectorAll(".zwp-tree__branch")].map((el) => getComputedStyle(el).borderLeftWidth);
    return { items, branchBorders };
  });
}

async function expectDashedTree(page: Page) {
  const { items, branchBorders } = await connectorStyles(page);
  expect(items).toHaveLength(24);
  for (const item of items) {
    expect(item.guide, item.id).toBe("dashed 1px");
    expect(item.elbow, item.id).toBe("dashed 1px");
    if (item.last) expect(Math.abs(item.guideHeight - item.rowHeight / 2), item.id).toBeLessThanOrEqual(1);
    else expect(item.guideHeight, item.id).toBeGreaterThanOrEqual(item.rowHeight);
  }
  expect(new Set(branchBorders)).toEqual(new Set(["0px"]));
}

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
}

test.describe("dashed tree", () => {
  for (const theme of ["light", "dark"] as const) {
    test(`renders dashed connectors in the ${theme} theme`, async ({ page }) => {
      await openPlanner(page);
      await setTheme(page, theme);
      await treeEntry(page, "home").click();
      await expectDashedTree(page);
    });
  }

  test("branch rows end with count, focus button and a rotating toggle box", async ({ page }) => {
    await openPlanner(page);
    const row = treeRow(page, "products");
    const classes = await row.evaluate((el) => [...el.children].map((child) => child.classList[0]));
    expect(classes).toEqual(["zwp-tree__entry", "zwp-mark-dots", "zwp-tree__count", "zwp-tree__focus", "zwp-tree__fold"]);
    expect(await treeRow(page, "about").locator(".zwp-tree__count, .zwp-tree__focus, .zwp-tree__fold").count()).toBe(0);

    const fold = row.locator(".zwp-tree__fold");
    const chevron = fold.locator("svg");
    const box = (await fold.boundingBox())!;
    expect(Math.round(box.width)).toBe(Math.round(box.height));
    expect(await fold.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe("solid");
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await expect.poll(() => chevron.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^matrix\(0, 1, -1, 0/);
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => chevron.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
  });

  test("the selected row has an accent bar on the sidebar edge", async ({ page }) => {
    await openPlanner(page);
    const row = treeRow(page, "products");
    await expect(row).toHaveClass(/zwp-tree__row--active/);
    expect(await row.evaluate((el) => getComputedStyle(el).boxShadow)).toMatch(/ 3px 0px 0px 0px inset$/);
    const rowBox = (await row.boundingBox())!;
    const listBox = (await page.locator(".zwp-tree__list").boundingBox())!;
    expect(Math.round(rowBox.x)).toBe(Math.round(listBox.x));
  });
});

test.describe("focusing a branch", () => {
  test("narrows the tree to the branch and broadens back", async ({ page }) => {
    await openPlanner(page);
    await expect(broadenButton(page)).toHaveCount(0);
    await expect(focusButton(page, "home")).toHaveAttribute("aria-disabled", "true");
    await expect(focusButton(page, "home")).toHaveAttribute("aria-label", "すでに「トップページ」だけを表示しています");

    const guides = focusButton(page, "guides");
    await expect(guides).toHaveAttribute("aria-label", "「ガイド」だけを表示");
    await expect(guides).toHaveAttribute("title", "ここだけを表示");
    await guides.click();
    expect(await entryIds(page)).toEqual(["guides", "leqa-guide-ep1", "mordax-data-guide-ep1", "oxi-coral-guide-ep1"]);
    await expect(broadenButton(page)).toBeVisible();
    await expect(focusButton(page, "guides")).toHaveAttribute("aria-disabled", "true");
    await expect(focusButton(page, "guides")).toHaveAttribute("tabindex", "-1");
    await expect(focusButton(page, "guides")).toHaveAttribute("title", "すでにここだけを表示しています");
    await expect(treeRow(page, "guides").locator(".zwp-tree__count")).toHaveCount(0);
    await expect(page.locator(".zwp-tree__foot")).toContainText("25 ページ");
    await expect(detailsTitle(page)).toHaveText("商品一覧");

    await broadenButton(page).click();
    await expect(page.locator(".zwp-tree__entry")).toHaveCount(25);
    await expect(broadenButton(page)).toHaveCount(0);
  });

  test("selecting a page outside the scope from the details broadens the tree and the map", async ({ page }) => {
    await openPlanner(page);
    await focusButton(page, "guides").click();
    await expect(treeEntry(page, "oxi-one")).toHaveCount(0);
    await expect(mapNode(page, "oxi-one")).toHaveCount(0);
    await details(page).locator(".zwp-details__child").filter({ hasText: "OXI ONE" }).first().click();
    await expect(treeEntry(page, "oxi-one")).toHaveAttribute("aria-current", "page");
    await expect(broadenButton(page)).toHaveCount(0);
    await expect(treeEntry(page, "oxi-one")).toBeInViewport();
    await expect(mapNode(page, "oxi-one")).toBeInViewport();
  });

  test("search lists only pages inside the scope", async ({ page }) => {
    await openPlanner(page);
    const query = page.locator(".zwp-tree__query");
    await query.fill("oxi");
    const ids = () => page.locator(".zwp-tree__row--result").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.treeId));
    expect(await ids()).toContain("brand-oxi");
    await query.fill("商品");
    const active = page.locator(".zwp-tree__row--result.zwp-tree__row--active .zwp-tree__entry");
    await expect(active).toHaveCount(1);
    const color = (selector: string) =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => getComputedStyle(el).color);
    expect(await color(".zwp-tree__row--result.zwp-tree__row--active .zwp-tree__entry")).toBe(
      await color(".zwp-tree__row--result.zwp-tree__row--active .zwp-tree__icon"),
    );
    await query.fill("");
    await focusButton(page, "guides").click();
    await query.fill("oxi");
    await expect(page.locator(".zwp-tree__row--result")).toHaveCount(1);
    expect(await ids()).toEqual(["oxi-coral-guide-ep1"]);
    await expect(broadenButton(page)).toBeVisible();
    await query.fill("ryk");
    await expect(page.locator(".zwp-tree__empty")).toHaveText("一致するページがありません");
  });

  test("fold-all acts on the branches inside the scope", async ({ page }) => {
    await openPlanner(page);
    const foldAll = page.locator(".zwp-tree__fold-all");
    await foldAll.click();
    await expect(treeRow(page, "guides").locator(".zwp-tree__fold")).toHaveAttribute("aria-expanded", "false");
    await focusButton(page, "guides").click();
    await expect(treeRow(page, "guides").locator(".zwp-tree__fold")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".zwp-tree__entry")).toHaveCount(4);
    await expect(foldAll).toBeDisabled();
    await broadenButton(page).click();
    await expect(treeRow(page, "brands").locator(".zwp-tree__fold")).toHaveAttribute("aria-expanded", "false");
    await foldAll.click();
    await expect(page.locator(".zwp-tree__entry")).toHaveCount(25);
  });

  test("focus and broaden buttons work from the keyboard and keep the place", async ({ page }) => {
    await openPlanner(page);
    await treeEntry(page, "products").focus();
    await page.keyboard.press("Tab");
    const focus = focusButton(page, "products");
    await expect(focus).toBeFocused();
    expect(await focus.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    await page.keyboard.press("Enter");
    await expect(broadenButton(page)).toBeVisible();
    await expect(treeEntry(page, "products")).toBeFocused();

    await page.keyboard.press("ArrowDown");
    await expect(treeEntry(page, "oxi-one")).toBeFocused();
    await page.keyboard.press("Home");
    await expect(treeEntry(page, "products")).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(broadenButton(page)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(broadenButton(page)).toHaveCount(0);
    await expect(treeEntry(page, "products")).toBeFocused();
  });
});

test.describe("tree drawer", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const theme of ["light", "dark"] as const) {
    test(`draws dashed connectors and touch-sized controls in the ${theme} theme`, async ({ page }) => {
      await openPlanner(page);
      await setTheme(page, theme);
      await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
      await expect(page.locator("#zwp-left")).toBeVisible();
      await expectDashedTree(page);
      for (const control of [focusButton(page, "products"), treeRow(page, "products").locator(".zwp-tree__fold")]) {
        const box = (await control.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(30);
        expect(box.height).toBeGreaterThanOrEqual(30);
      }
      await focusButton(page, "products").click();
      const broaden = (await broadenButton(page).boundingBox())!;
      expect(broaden.height).toBeGreaterThanOrEqual(30);
    });
  }
});
