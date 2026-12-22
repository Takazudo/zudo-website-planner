import type { Page } from "@playwright/test";
import { detailsTitle, displaySettingsButton, expect, mapNode, openPlanner, projectSelect, test } from "../support/fixtures.js";

const FIELD_NOTES = "planner/field-notes.json";
const ARTICLES = "field-notes-articles";
const ITINERARIES = "travel-notes-itineraries";
const DRAFTS = "travel-notes-drafts";

async function openFieldNotes(page: Page) {
  await openPlanner(page);
  await projectSelect(page).selectOption(FIELD_NOTES);
  await expect(mapNode(page, ARTICLES)).toBeVisible();
}

const spreadToggle = (page: Page, id: string) => mapNode(page, id).locator(".zwp-node__toggle--spread");
const tiles = (page: Page, id: string) => mapNode(page, id).locator(".zwp-spread__page");
const tile = (page: Page, memberId: string) => page.locator(`.zwp-spread__page[data-member-id="${memberId}"]`);
const spreadNodes = (page: Page) => page.locator(".zwp-map .zwp-node--spread");

// The fictional field-notes project: Articles holds 1,500 pages, Itineraries 1 and Drafts none.
test.describe("collection spread", () => {
  test("spreads one collection into bounded tiles, selects a page from a tile and gathers it back", async ({ page }) => {
    await openFieldNotes(page);
    const toggle = spreadToggle(page, ARTICLES);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveAccessibleName("「Articles」の 1,500 ページを展開");
    await expect(spreadToggle(page, DRAFTS)).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(mapNode(page, ARTICLES)).toHaveClass(/zwp-node--spread/);
    // 200 member tiles plus one tile for the rest; the other collections stay stacked.
    await expect(tiles(page, ARTICLES)).toHaveCount(201);
    await expect(mapNode(page, ARTICLES).locator(".zwp-spread__rest")).toContainText("ほか 1,300 ページ");
    await expect(spreadNodes(page)).toHaveCount(1);

    await tile(page, "fn-0003").click();
    await expect(detailsTitle(page)).toHaveText("Field Note 0003: Notes from the Moss");
    await expect(tile(page, "fn-0003")).toHaveAttribute("aria-pressed", "true");

    // The rest tile opens the collection and its full list.
    await mapNode(page, ARTICLES).locator(".zwp-spread__rest").click();
    await expect(detailsTitle(page)).toHaveText("Articles");

    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(tiles(page, ARTICLES)).toHaveCount(0);
  });

  test("keeps the other nodes of the level at its left edge while a collection is spread", async ({ page }) => {
    await openFieldNotes(page);
    await spreadToggle(page, ARTICLES).click();
    await expect(tiles(page, ARTICLES)).toHaveCount(201);
    await expect(async () => {
      const about = (await mapNode(page, "field-notes-about").boundingBox())!;
      const articles = (await mapNode(page, ARTICLES).boundingBox())!;
      expect(articles.width).toBeGreaterThan(about.width * 3);
      expect(Math.abs(about.x - articles.x)).toBeLessThan(1);
    }).toPass();
  });

  test("expand-all never spreads collections; the toolbar spreads and gathers them all", async ({ page }) => {
    await openFieldNotes(page);
    const expandAll = page.getByRole("button", { name: "マップをすべて展開" });
    if (await expandAll.isVisible()) await expandAll.click();
    await page.getByRole("button", { name: "マップを折りたたむ" }).click();
    await page.getByRole("button", { name: "マップをすべて展開" }).click();
    await expect(spreadNodes(page)).toHaveCount(0);

    await page.getByRole("button", { name: "コレクションのページをすべて展開" }).click();
    // Every collection with pages spreads; the empty one has nothing to show.
    await expect(spreadNodes(page)).toHaveCount(2);
    await expect(tiles(page, ITINERARIES)).toHaveCount(1);
    await expect(mapNode(page, DRAFTS)).not.toHaveClass(/zwp-node--spread/);

    // Folding the map leaves spread collections spread.
    await page.getByRole("button", { name: "マップを折りたたむ" }).click();
    await page.getByRole("button", { name: "マップをすべて展開" }).click();
    await expect(spreadNodes(page)).toHaveCount(2);

    await page.getByRole("button", { name: "コレクションをすべてまとめる" }).click();
    await expect(spreadNodes(page)).toHaveCount(0);
  });

  test("the display settings spread and gather every collection", async ({ page }) => {
    await openFieldNotes(page);
    await displaySettingsButton(page).click();
    const panel = page.getByRole("dialog", { name: "表示設定" });
    const spreadGroup = panel.locator(".zwp-map-settings__spread");
    await expect(spreadGroup).toContainText("コレクションのページ");
    await spreadGroup.getByRole("button", { name: "すべて展開" }).click();
    await expect(panel).toBeHidden();
    await expect(spreadNodes(page)).toHaveCount(2);

    await displaySettingsButton(page).click();
    await spreadGroup.getByRole("button", { name: "すべてまとめる" }).click();
    await expect(spreadNodes(page)).toHaveCount(0);
  });

  test("projects without collections show no spread controls", async ({ page }) => {
    await openPlanner(page);
    await expect(page.locator(".zwp-map__spread-all")).toBeHidden();
    await displaySettingsButton(page).click();
    await expect(page.getByRole("dialog", { name: "表示設定" }).locator(".zwp-map-settings__spread")).toBeHidden();
  });
});

test.describe("collection spread on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("spreads into two columns that fit the screen and selects a page by tap", async ({ page }) => {
    await openFieldNotes(page);
    // Switching projects selects its root, which opens the details drawer on a phone.
    const backdrop = page.locator(".zwp-details-backdrop");
    if (await backdrop.isVisible()) await backdrop.click({ position: { x: 5, y: 300 } });
    await expect(backdrop).toBeHidden();
    const spreadAll = (await page.locator(".zwp-map__spread-all").boundingBox())!;
    expect(Math.min(spreadAll.width, spreadAll.height)).toBeGreaterThanOrEqual(32);

    await spreadToggle(page, ARTICLES).tap();
    await expect(tiles(page, ARTICLES)).toHaveCount(201);
    const columns = await mapNode(page, ARTICLES)
      .locator(".zwp-spread")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    expect(columns).toBe(2);
    await page.getByRole("button", { name: "全体を表示" }).click();
    await expect(async () => {
      const frame = (await mapNode(page, ARTICLES).boundingBox())!;
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.width).toBeLessThanOrEqual(390);
    }).toPass();

    await tile(page, "fn-0002").tap();
    await expect(detailsTitle(page)).toHaveText("Field Note 0002: Notes from the Tide");
  });
});
