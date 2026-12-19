import { expect, mapNode, nodeBoxes, openPlanner, test, treeEntry } from "../support/fixtures.js";

// The full public demo: ~800 production pages over three projects (apps/demo).
test.use({ initialSelection: null });

const footer = (page: import("@playwright/test").Page) => page.locator(".zwp-tree__foot");
const project = (page: import("@playwright/test").Page) => page.locator(".zwp-project__select");

test("opens the Japanese site as a readable outline", async ({ page }) => {
  await openPlanner(page);
  await expect(project(page)).toHaveValue("planner/sitemap.json");
  await expect(project(page).locator("option")).toHaveText([
    "Takazudo Modular / 日本語",
    "Takazudo Modular / English",
    "Takazudo Modular / ガイド",
  ]);
  await expect(footer(page)).toContainText("426 ページ");
  // Large projects fold the sidebar to the first level; every page stays reachable.
  await expect(page.locator(".zwp-tree__entry")).toHaveCount(15);
  await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(15);
  await treeEntry(page, "products").locator("xpath=..").locator("button[aria-expanded]").first().click();
  await expect(page.locator(".zwp-tree__entry")).toHaveCount(155);
});

test("searches titles, labels and paths across the whole site", async ({ page }) => {
  await openPlanner(page);
  const query = page.locator(".zwp-tree__query");
  await query.fill("/tags/");
  await expect(page.locator(".zwp-tree__row--result")).toHaveCount(88);
  await query.fill("10BOX 004");
  await page.locator(".zwp-tree__row--result").first().click();
  await expect(page.locator(".zwp-details__title h1")).toHaveText("zudo-case 手作りケース: 10BOX 004");
});

test("a scoped search points to matches outside the branch", async ({ page }) => {
  await openPlanner(page);
  await page.locator('.zwp-tree__row[data-tree-id="products"] .zwp-tree__focus').click();
  await page.locator(".zwp-tree__query").fill("oxi");
  await expect(page.locator(".zwp-tree__row--result")).toHaveCount(8);
  await expect(page.locator(".zwp-tree__outside")).toContainText("このブランチの外に 40 件");
  await page.getByRole("button", { name: "ツリー全体を検索" }).click();
  await expect(page.locator(".zwp-tree__row--result")).toHaveCount(48);
  await expect(page.locator(".zwp-tree__outside")).toHaveCount(0);
});

test("expands a 140-page branch on the map without overlapping cards", async ({ page }) => {
  await openPlanner(page);
  await mapNode(page, "products").locator(".zwp-node__toggle").click();
  await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(155);
  await page.getByRole("button", { name: "全体を表示" }).click();
  const boxes = await nodeBoxes(page);
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i]!, boxes[j]!];
      const overlap = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
      expect(overlap, `${a.id} / ${b.id}`).toBe(false);
    }
});

test("switches to the independently derived English site", async ({ page }) => {
  await openPlanner(page);
  await project(page).selectOption("planner/sitemap-en.json");
  await expect(footer(page)).toContainText("375 ページ");
  await expect(treeEntry(page, "en-home")).toBeVisible();
  await project(page).selectOption("planner/guides.json");
  await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(10);
});
