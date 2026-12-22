import type { Page } from "@playwright/test";
import { applyProjectJson, findNode, readProjectJson } from "../support/editing.js";
import {
  camera,
  details,
  detailsTitle,
  expect,
  layoutButton,
  mapNode,
  mapNodes,
  mapSurface,
  nodeBoxes,
  openPlanner,
  projectSelect,
  setMode,
  test,
  treeEntry,
} from "../support/fixtures.js";
import { addExampleMarks, bulkBar, legendButton, legendDialog } from "../support/marks.js";

const focusButton = (page: Page, id: string) => page.locator(`.zwp-tree__row[data-tree-id="${id}"] .zwp-tree__focus`);
const broadenButton = (page: Page) => page.getByRole("button", { name: "ツリーを広げる" });
const chip = (page: Page) => page.locator(".zwp-map__scope");
const mapIds = (page: Page) => mapNodes(page).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.nodeId!));
const treeIds = (page: Page) =>
  page.locator(".zwp-tree__entry").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.treeEntry!));
const GUIDES = ["guides", "leqa-guide-ep1", "mordax-data-guide-ep1", "oxi-coral-guide-ep1"];

/** Every drawn card is inside the map and clear of the toolbar and the chip. */
async function expectFitted(page: Page) {
  const map = (await page.locator(".zwp-map").boundingBox())!;
  const toolbar = (await page.locator(".zwp-map__toolbar").boundingBox())!;
  for (const box of await nodeBoxes(page)) {
    expect(box.x, box.id).toBeGreaterThanOrEqual(map.x);
    expect(box.x + box.w, box.id).toBeLessThanOrEqual(map.x + map.width);
    expect(box.y, box.id).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
    expect(box.y + box.h, box.id).toBeLessThanOrEqual(map.y + map.height);
  }
}

for (const layout of ["横型", "縦型"] as const) {
  test(`the map follows the narrowed sidebar and comes back with its folds (${layout})`, async ({ page }) => {
    await openPlanner(page);
    await layoutButton(page, layout).click();
    await mapNode(page, "support").locator(".zwp-node__toggle").click();
    const whole = await mapIds(page);
    const json = await readProjectJson(page);
    // Pan, so that narrowing has to refit.
    await mapSurface(page).focus();
    await page.keyboard.press("ArrowLeft");

    await focusButton(page, "guides").click();
    await expect(mapNodes(page)).toHaveCount(4);
    await expect.poll(() => mapIds(page)).toEqual(GUIDES);
    await expect.poll(() => treeIds(page)).toEqual(GUIDES);
    await expect(mapNode(page, "guides")).toHaveClass(/zwp-node--root/);
    await expect(detailsTitle(page)).toHaveText("商品一覧");
    await expect(chip(page)).toHaveText("「ガイド」だけを表示中");
    await expectFitted(page);
    expect(await readProjectJson(page)).toEqual(json);

    await broadenButton(page).click();
    await expect(chip(page)).toHaveCount(0);
    await expect.poll(() => mapIds(page)).toEqual(whole);
  });
}

test("folds of a branch are its own, and fold-all stays inside it", async ({ page }) => {
  await openPlanner(page);
  const whole = await mapIds(page);
  await focusButton(page, "guides").click();
  await mapNode(page, "guides").locator(".zwp-node__toggle").click();
  await expect.poll(() => mapIds(page)).toEqual(["guides"]);
  await page.getByRole("button", { name: "マップをすべて展開" }).click();
  await expect.poll(() => mapIds(page)).toEqual(GUIDES);
  await page.getByRole("button", { name: "マップを折りたたむ" }).click();
  await expect.poll(() => mapIds(page)).toEqual(["guides"]);
  await broadenButton(page).click();
  await expect.poll(() => mapIds(page)).toEqual(whole);
});

test("the chip returns to the whole tree, also with the sidebar hidden, and Esc does not", async ({ page }) => {
  await openPlanner(page);
  const whole = await mapIds(page);
  await focusButton(page, "guides").click();
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await expect(chip(page)).toBeVisible();
  const minimap = (await page.locator(".zwp-minimap").boundingBox())!;
  const box = (await chip(page).boundingBox())!;
  expect(box.y + box.height).toBeLessThan(minimap.y);
  await mapSurface(page).focus();
  await page.keyboard.press("Escape");
  await expect(chip(page)).toBeVisible();
  await page.getByRole("button", { name: "絞り込みを解除" }).click();
  await expect(chip(page)).toHaveCount(0);
  await expect(mapSurface(page)).toBeFocused();
  await expect.poll(() => mapIds(page)).toEqual(whole);
});

test("the chip follows the page name setting", async ({ page }) => {
  await openPlanner(page);
  await focusButton(page, "products").click();
  const label = await chip(page).textContent();
  await page.getByRole("button", { name: "表示設定" }).click();
  await page.getByRole("button", { name: "正式タイトル" }).click();
  const title = await mapNode(page, "products").locator(".zwp-node__label").textContent();
  await expect(chip(page)).toHaveText(`「${title}」だけを表示中`);
  expect(label).toContain("だけを表示中");
});

test("selecting a page inside the branch keeps it, and one outside widens tree and map together", async ({ page }) => {
  await openPlanner(page);
  await focusButton(page, "guides").click();
  await mapNode(page, "leqa-guide-ep1").locator(".zwp-node__card").click();
  await expect(treeEntry(page, "leqa-guide-ep1")).toHaveAttribute("aria-current", "page");
  await expect(chip(page)).toBeVisible();
  await details(page).getByRole("button", { name: "ガイド" }).first().click();
  await expect(detailsTitle(page)).toHaveText("ガイド");
  await expect(chip(page)).toBeVisible();
  await details(page).getByRole("button", { name: "トップページ" }).first().click();
  await expect(chip(page)).toHaveCount(0);
  await expect(broadenButton(page)).toHaveCount(0);
  await expect(mapNode(page, "about")).toBeVisible();
});

test("spreading every collection leaves those outside the branch alone", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  const project = await readProjectJson(page);
  for (const id of ["guides", "support"])
    findNode(project, id).collections = [
      { id: `${id}-posts`, title: `${id} posts`, pages: [{ id: `${id}-post`, title: "Post", path: `/${id}/post/` }] },
    ];
  await applyProjectJson(page, project);
  await focusButton(page, "guides").click();
  await page.getByRole("button", { name: "コレクションのページをすべて展開" }).click();
  await expect(mapNode(page, "guides-posts")).toHaveClass(/zwp-node--spread/);
  await broadenButton(page).click();
  await page.getByRole("button", { name: "マップをすべて展開" }).click();
  await expect(mapNode(page, "guides-posts")).toHaveClass(/zwp-node--spread/);
  await expect(mapNode(page, "support-posts")).not.toHaveClass(/zwp-node--spread/);
});

test("highlighting and the bulk bar tell what is outside the branch", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await addExampleMarks(page);
  await treeEntry(page, "about").click();
  await treeEntry(page, "leqa-guide-ep1").click({ modifiers: ["Shift"] });
  await mapSurface(page).focus();
  await page.keyboard.press("1");
  await focusButton(page, "guides").click();
  await expect(bulkBar(page)).toContainText("2 ページ");
  await expect(bulkBar(page)).toContainText("うち 1 は非表示");

  await legendButton(page).click();
  const row = legendDialog(page).locator(".zwp-legend__row").first();
  await expect(row.locator(".zwp-legend__count")).toHaveText("2");
  await row.click();
  await expect(legendDialog(page)).toContainText("1 ページを強調中。このブランチの外に 1 件");
  await legendDialog(page).getByRole("button", { name: "すべて選択" }).click();
  await expect(chip(page)).toBeVisible();
  await expect(detailsTitle(page)).not.toHaveText("");
  await expect(page.locator(".zwp-map .zwp-node--chosen")).toHaveCount(1);
});

test("a mark key does nothing while the selected page is outside the branch", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await addExampleMarks(page);
  const before = await readProjectJson(page);
  await focusButton(page, "guides").click();
  await mapSurface(page).focus();
  await page.keyboard.press("1");
  expect(await readProjectJson(page)).toEqual(before);
  await mapNode(page, "leqa-guide-ep1").locator(".zwp-node__card").click();
  await page.keyboard.press("1");
  await expect(mapNode(page, "leqa-guide-ep1")).toHaveClass(/zwp-node--marked/);
});

test("the branch is kept per project", async ({ page }) => {
  await openPlanner(page);
  await focusButton(page, "guides").click();
  await projectSelect(page).selectOption("planner/guides.json");
  await expect(chip(page)).toHaveCount(0);
  await projectSelect(page).selectOption("planner/sitemap.json");
  await expect(chip(page)).toBeVisible();
  await expect.poll(() => mapIds(page)).toEqual(GUIDES);
  await expect.poll(() => treeIds(page)).toEqual(GUIDES);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the chip sits below the toolbar and does not cover the map", async ({ page }) => {
    await openPlanner(page);
    await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
    await focusButton(page, "products").click();
    await page.locator(".zwp-shade").click({ position: { x: 380, y: 400 } });
    await expect(page.locator("#zwp-left")).toBeHidden();
    const box = (await chip(page).boundingBox())!;
    const toolbar = (await page.locator(".zwp-map__toolbar").boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    const root = (await mapNode(page, "products").boundingBox())!;
    expect(root.y).toBeGreaterThanOrEqual(box.y + box.height);
    const before = await camera(page);
    await page.getByRole("button", { name: "絞り込みを解除" }).click();
    await expect(chip(page)).toHaveCount(0);
    await expect.poll(() => camera(page)).not.toBe(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
