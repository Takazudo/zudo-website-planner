import type { Page } from "@playwright/test";
import { details, detailsTitle, expect, mapNode, openPlanner, saveState, setMode, test, treeEntry } from "../support/fixtures.js";
import { appendToNote, readProjectJson } from "../support/editing.js";

const FIELD_NOTES = "planner/field-notes.json";
const ARTICLES = "field-notes-articles";

async function openFieldNotes(page: Page) {
  await openPlanner(page);
  await page.locator(".zwp-project__select").selectOption(FIELD_NOTES);
  await expect(mapNode(page, ARTICLES)).toBeVisible();
}

const memberRows = (page: Page) => page.locator(".zwp-collection__member");
const collectionQuery = (page: Page) => page.getByRole("searchbox", { name: "このコレクション内を名前・URLで検索" });

// A fictional 1,500-page collection: one stacked node on the map, a bounded member list, every page reachable.
test.describe("page collections", () => {
  test("draws one stacked node with a count and mounts none of its 1,500 pages", async ({ page }) => {
    await openFieldNotes(page);
    const node = mapNode(page, ARTICLES);
    await expect(node).toHaveAttribute("data-node-kind", "collection");
    await expect(node.locator(".zwp-node__label")).toHaveText("Articles");
    await expect(node.locator(".zwp-node__count")).toHaveText("1,500 ページ");
    await expect(node.locator(".zwp-node__layer")).toHaveCount(2);
    await expect(mapNode(page, "field-notes-about").locator(".zwp-node__layer")).toHaveCount(0);
    // Pages, the three collection nodes, and no member cards.
    await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(8);
    await expect(page.locator('.zwp-map [data-node-id^="fn-"]')).toHaveCount(0);
    await expect(mapNode(page, "travel-notes-drafts").locator(".zwp-node__count")).toHaveText("0 ページ");
    // The connector to a collection is drawn as a grouping, not a page link.
    await expect(page.locator(`.zwp-map__link--group[data-link-id="${ARTICLES}"]`)).toHaveCount(1);
    await expect(page.locator('.zwp-map__link--group[data-link-id="field-notes-about"]')).toHaveCount(0);

    // Tree: a collection row with its member count; real pages include members, collections do not.
    await expect(page.locator(`.zwp-tree__row[data-tree-id="${ARTICLES}"] .zwp-tree__count--collection`)).toHaveText("1,500");
    await expect(page.locator(".zwp-tree__foot")).toContainText("1,506 ページ");
    await expect(page.locator('.zwp-tree [data-tree-id^="fn-"]')).toHaveCount(0);

    // A long collection label wraps on the card instead of being clipped.
    const long = mapNode(page, "travel-notes-itineraries").locator(".zwp-node__label");
    const fits = await long.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1);
    expect(fits).toBe(true);
  });

  test("opens a bounded, searchable member list and keeps keyboard focus through open and return", async ({ page }) => {
    await openFieldNotes(page);
    await treeEntry(page, ARTICLES).focus();
    await page.keyboard.press("Enter");
    await expect(detailsTitle(page)).toHaveText("Articles");
    await expect(details(page).locator(".zwp-collection__kind")).toContainText("1,500 ページ");
    await expect(memberRows(page)).toHaveCount(50);
    await expect(details(page).locator(".zwp-collection__status")).toHaveText("1,500 件（1–50 件目を表示中）");
    await details(page).getByRole("button", { name: "さらに 50 件を表示" }).click();
    await expect(memberRows(page)).toHaveCount(100);
    await expect(page.locator('[data-member-id="fn-0051"]')).toBeFocused();

    await collectionQuery(page).fill("coastline");
    await expect(memberRows(page)).toHaveCount(1);
    await collectionQuery(page).press("ArrowDown");
    await expect(page.locator('[data-member-id="fn-1497"]')).toBeFocused();
    await page.keyboard.press("Enter");

    // The member keeps its full title, canonical URL, Markdown and props.
    await expect(detailsTitle(page)).toHaveText(
      "Field Note 1497: The very long walk along the northern coastline, with every tide pool, lighthouse and fishing village noted on the way",
    );
    await expect(details(page).locator(".zwp-details__path")).toHaveText("/field-notes/1497-coastline/");
    await expect(details(page).locator(".zwp-note__view h2")).toHaveText("Summary");
    await expect(details(page).locator(".zwp-prop")).toHaveCount(2);
    await expect(details(page).locator(".zwp-prop").nth(1).locator("a")).toHaveAttribute(
      "href",
      "https://example.test/field-notes/1497-coastline/",
    );
    const back = details(page).locator(".zwp-details__collection-back");
    await expect(back).toBeFocused();
    await expect(back).toContainText("Articles");
    await expect(back).toContainText("1,497 / 1,500");
    // Map and tree show the member through its collection.
    await expect(mapNode(page, ARTICLES)).toHaveClass(/zwp-node--holds/);
    await expect(page.locator('.zwp-tree__row--member[data-tree-id="fn-1497"]')).toBeVisible();

    await page.keyboard.press("Enter");
    await expect(detailsTitle(page)).toHaveText("Articles");
    await expect(collectionQuery(page)).toHaveValue("coastline");
    await expect(page.locator('[data-member-id="fn-1497"]')).toBeFocused();
  });

  test("returning to a far member mounts only its block of the list", async ({ page }) => {
    await openFieldNotes(page);
    await page.locator(".zwp-tree__query").fill("Field Note 1490");
    await page.locator(".zwp-tree__query").press("Enter");
    await expect(detailsTitle(page)).toHaveText("Field Note 1490: Notes from the Canyon");
    await details(page).locator(".zwp-details__collection-back").click();
    await expect(page.locator('[data-member-id="fn-1490"]')).toBeFocused();
    await expect(memberRows(page)).toHaveCount(50);
    await expect(details(page).locator(".zwp-collection__status")).toHaveText("1,500 件（1,451–1,500 件目を表示中）");
    await details(page).getByRole("button", { name: "前の 50 件を表示" }).click();
    await expect(memberRows(page)).toHaveCount(100);
  });

  test("finds collection pages from the planner search with their collection context", async ({ page }) => {
    await openFieldNotes(page);
    const query = page.locator(".zwp-tree__query");
    await query.fill("1497");
    const result = page.locator('.zwp-tree__row--result[data-tree-id="fn-1497"]');
    await expect(result).toBeVisible();
    await expect(result.locator(".zwp-tree__sub--context")).toHaveText("Field Notes › Articles");
    // A short query over every member mounts a bounded number of rows.
    await query.fill("field note");
    await expect(page.locator(".zwp-tree__row--result")).toHaveCount(200);
    await expect(page.locator(".zwp-tree__more")).toContainText("ほかに 1,302 件");
    await query.fill("articles");
    await page.locator(`.zwp-tree__row--result[data-tree-id="${ARTICLES}"] .zwp-tree__entry`).click();
    await expect(detailsTitle(page)).toHaveText("Articles");
  });

  test("read mode shows member details without edit controls; edit mode records member edits", async ({ page }) => {
    await openFieldNotes(page);
    await treeEntry(page, ARTICLES).click();
    await page.locator('[data-member-id="fn-0002"]').click();
    await expect(detailsTitle(page)).toHaveText("Field Note 0002: Notes from the Tide");
    await expect(details(page).getByRole("button", { name: "編集" })).toHaveCount(0);

    await setMode(page, "edit");
    await appendToNote(page, "Edited member note");
    await expect(saveState(page)).toHaveText("変更 1 件");
    const project = await readProjectJson(page);
    const articles = (project.root.children as { id: string; collections?: { id: string; pages: { id: string; body?: string }[] }[] }[])
      .find((n) => n.id === "field-notes")!
      .collections!.find((c) => c.id === ARTICLES)!;
    expect(articles.pages).toHaveLength(1500);
    expect(articles.pages[1].body).toContain("Edited member note");
  });
});
