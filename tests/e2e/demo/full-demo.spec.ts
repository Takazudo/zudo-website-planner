import {
  expect,
  mapNode,
  mapNodes,
  nodeBoxes,
  openPlanner,
  projectSelect,
  setMode,
  test,
  treeEntry,
  treeQuery,
  treeResults,
} from "../support/fixtures.js";
import { closeProjectNote, openProjectNote, projectNote } from "../support/project-note.js";
import { activeRow, openPalette, paletteQuery, paletteRows, runCommand } from "../support/palette.js";
import { boxTool, bulkBar, legendButton, legendDialog } from "../support/marks.js";

// The full public demo: ~800 production pages over three projects (apps/demo).
test.use({ initialSelection: null });

const footer = (page: import("@playwright/test").Page) => page.locator(".zwp-tree__foot");

test("opens the Japanese site as a readable outline", async ({ page }) => {
  await openPlanner(page);
  await expect(projectSelect(page)).toHaveValue("planner/sitemap.json");
  await expect(projectSelect(page).locator("option")).toHaveText([
    "Takazudo Modular / 日本語",
    "Takazudo Modular / English",
    "Takazudo Modular / ガイド",
  ]);
  await expect(footer(page)).toContainText("426 ページ");
  // Large projects fold the sidebar to the first level; every page stays reachable.
  await expect(page.locator(".zwp-tree__entry")).toHaveCount(15);
  await expect(mapNodes(page)).toHaveCount(15);
  await treeEntry(page, "products").locator("xpath=..").locator("button[aria-expanded]").first().click();
  await expect(page.locator(".zwp-tree__entry")).toHaveCount(155);
});

test("searches titles, labels and paths across the whole site", async ({ page }) => {
  await openPlanner(page);
  const query = treeQuery(page);
  await query.fill("/tags/");
  await expect(treeResults(page)).toHaveCount(88);
  await query.fill("10BOX 004");
  await treeResults(page).first().click();
  await expect(page.locator(".zwp-details__title h1")).toHaveText("zudo-case 手作りケース: 10BOX 004");
});

test("a scoped search points to matches outside the branch", async ({ page }) => {
  await openPlanner(page);
  await page.locator('.zwp-tree__row[data-tree-id="products"] .zwp-tree__focus').click();
  await treeQuery(page).fill("oxi");
  await expect(treeResults(page)).toHaveCount(8);
  await expect(page.locator(".zwp-tree__outside")).toContainText("このブランチの外に 40 件");
  await page.getByRole("button", { name: "ツリー全体を検索" }).click();
  await expect(treeResults(page)).toHaveCount(48);
  await expect(page.locator(".zwp-tree__outside")).toHaveCount(0);
});

test("the map shows only the brand list, and a 140-page branch opens at a readable size", async ({ page }) => {
  await openPlanner(page);
  const focus = (id: string) => page.locator(`.zwp-tree__row[data-tree-id="${id}"] .zwp-tree__focus`);
  await focus("products").click();
  await expect(mapNodes(page)).toHaveCount(141);
  await expect(mapNode(page, "products")).toBeInViewport();
  const card = (await mapNode(page, "products").boundingBox())!;
  expect(card.width).toBeGreaterThan(100);
  await page.getByRole("button", { name: "全体を表示" }).click();
  await expect.poll(async () => (await mapNode(page, "products").boundingBox())!.width).toBeLessThan(40);
  // Everything stays in view when the map is resized.
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await expect.poll(async () => (await page.locator(".zwp-map").boundingBox())!.x).toBe(0);
  expect((await mapNode(page, "products").boundingBox())!.width).toBeLessThan(40);
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();

  await projectSelect(page).selectOption("planner/sitemap-en.json");
  await expect(mapNodes(page)).toHaveCount(12);
  await focus("en-brands").click();
  await expect(mapNodes(page)).toHaveCount(16);
  await expect(page.locator(".zwp-map__scope")).toContainText("Brand List");
  await page.getByRole("button", { name: "ツリーを広げる" }).click();
  await expect(mapNodes(page)).toHaveCount(12);
});

test("expands a 140-page branch on the map without overlapping cards", async ({ page }) => {
  await openPlanner(page);
  await mapNode(page, "products").locator(".zwp-node__toggle").click();
  await expect(mapNodes(page)).toHaveCount(155);
  await page.getByRole("button", { name: "全体を表示" }).click();
  const boxes = await nodeBoxes(page);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i]!, boxes[j]!];
      const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
      expect(overlap, `${a.id} / ${b.id}`).toBe(false);
    }
});

test("opens with a legend and highlights the pages without an English version", async ({ page }) => {
  await openPlanner(page);
  await expect(mapNode(page, "home")).toHaveClass(/zwp-node--marked/);
  await legendButton(page).click();
  await expect(legendDialog(page).locator(".zwp-legend__row")).toHaveCount(6);
  await legendDialog(page).locator(".zwp-legend__row").filter({ hasText: "英語版なし" }).click();
  await legendDialog(page).getByRole("button", { name: "開いて表示" }).click();
  await expect(legendButton(page)).toContainText("強調中");
  await expect(mapNode(page, "meta")).toBeVisible();
  await projectSelect(page).selectOption("planner/sitemap-en.json");
  await legendButton(page).click();
  await expect(legendDialog(page).locator(".zwp-legend__row")).toHaveCount(5);
});

test("remembers which legend colors are off the map, per project", async ({ page }) => {
  await openPlanner(page);
  const marked = page.locator(".zwp-map .zwp-node--marked");
  const eyes = legendDialog(page).locator(".zwp-legend__eye");
  await expect(marked).not.toHaveCount(0);
  await legendButton(page).click();
  await expect(eyes).toHaveCount(6);
  for (const eye of await eyes.all()) await eye.click();
  await expect(marked).toHaveCount(0);
  await page.reload();
  await expect(mapNodes(page).first()).toBeVisible();
  await expect(marked).toHaveCount(0);
  await projectSelect(page).selectOption("planner/sitemap-en.json");
  await expect(marked).not.toHaveCount(0);
  await projectSelect(page).selectOption("planner/sitemap.json");
  await expect(marked).toHaveCount(0);
  await legendButton(page).click();
  await eyes.first().click();
  await expect(eyes.first()).toHaveAttribute("aria-pressed", "true");
  await expect(legendButton(page).locator(".zwp-mark-dots i")).toHaveCount(1);
});

test("switches to the independently derived English site", async ({ page }) => {
  await openPlanner(page);
  await projectSelect(page).selectOption("planner/sitemap-en.json");
  await expect(footer(page)).toContainText("375 ページ");
  await expect(treeEntry(page, "en-home")).toBeVisible();
  await projectSelect(page).selectOption("planner/guides.json");
  await expect(mapNodes(page)).toHaveCount(10);
});

test("a selection box over the whole open site toggles classes without rendering nodes", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await page.getByRole("button", { name: "マップをすべて展開" }).click();
  await expect(mapNodes(page)).toHaveCount(426);
  await page.getByRole("button", { name: "全体を表示" }).click();
  await boxTool(page).click();
  await page.evaluate(() => {
    const state = window as unknown as { __rendered: number };
    state.__rendered = 0;
    new MutationObserver((records) => (state.__rendered += records.length)).observe(document.querySelector(".zwp-map__world")!, {
      childList: true,
      subtree: true,
    });
  });
  const map = (await page.locator(".zwp-map").boundingBox())!;
  await page.mouse.move(map.x + 40, map.y + 140);
  await page.mouse.down();
  await page.mouse.move(map.x + map.width - 40, map.y + map.height - 100, { steps: 20 });
  const hits = await page.locator(".zwp-map__hit").count();
  expect(hits).toBeGreaterThan(50);
  expect(await page.evaluate(() => (window as unknown as { __rendered: number }).__rendered)).toBe(0);
  await page.mouse.up();
  await expect(bulkBar(page)).toBeVisible();
});

test("the Japanese and English projects show their project notes in read mode", async ({ page }) => {
  await openPlanner(page);
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-markdown h2")).toHaveText(["このプロジェクトについて", "TODO"]);
  await closeProjectNote(page);
  await projectSelect(page).selectOption("planner/sitemap-en.json");
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-markdown h2")).toHaveText(["About this project", "TODO"]);
  await expect(projectNote(page).locator(".zwp-markdown input[type=checkbox]")).toHaveCount(4);
});

test("the command palette opens a page anywhere in the 426-page site", async ({ page }) => {
  await openPlanner(page);
  await openPalette(page);
  await page.keyboard.press("Escape");
  await runCommand(page, "ページへ", "ページへ移動");
  await expect(paletteRows(page)).toHaveCount(50);
  await expect(page.locator(".zwp-palette__note")).toContainText("ほかに 376 件");
  await paletteQuery(page).fill("10BOX 004");
  await expect(activeRow(page)).toContainText("10BOX 004");
  await page.keyboard.press("Enter");
  await expect(page.locator(".zwp-details__title h1")).toHaveText("zudo-case 手作りケース: 10BOX 004");
});
