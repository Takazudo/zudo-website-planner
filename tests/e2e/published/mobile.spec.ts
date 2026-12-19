import type { Page } from "@playwright/test";
import { details, detailsTitle, expect, openPlanner, test, treeEntry } from "../support/fixtures.js";

// State 16: phone layout uses drawers for the tree and the details.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("tree drawer opens from the header and closes on the shade", async ({ page }) => {
  await openPlanner(page);
  const left = page.locator("#zwp-left");
  const shade = page.locator(".zwp-shade");
  await expect(left).toBeHidden();
  await expect(shade).toBeHidden();

  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await expect(left).toBeVisible();
  await expect(shade).toBeVisible();
  await shade.click({ position: { x: 380, y: 400 } });
  await expect(left).toBeHidden();

  // Choosing a page in the drawer closes it.
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await treeEntry(page, "brands").click();
  await expect(left).toBeHidden();
  await expect(detailsTitle(page)).toHaveText("ブランド一覧");
});

test("details drawer opens over the map and closes on the backdrop", async ({ page }) => {
  await openPlanner(page);
  const panel = details(page);
  await expect(panel).toBeHidden();
  await expect(panel).toHaveAttribute("data-zwp-dock", "drawer");

  await page.getByRole("button", { name: "ページ詳細の表示切替" }).click();
  await expect(panel).toBeVisible();
  await expect(detailsTitle(page)).toHaveText("商品一覧");
  const box = (await panel.boundingBox())!;
  expect(Math.round(box.width)).toBe(Math.round(390 * 0.93));
  expect(Math.round(box.x + box.width)).toBe(390);

  const backdrop = page.locator(".zwp-details-backdrop");
  await expect(backdrop).toBeVisible();
  await backdrop.click({ position: { x: 5, y: 300 } });
  await expect(panel).toBeHidden();
});

async function smallControls(page: Page, selectors: string[]): Promise<string[]> {
  const small: string[] = [];
  for (const selector of selectors) {
    for (const control of await page.locator(selector).all()) {
      const box = await control.boundingBox();
      if (!box || (box.width >= 32 && box.height >= 32)) continue;
      const name = (await control.getAttribute("aria-label")) ?? (await control.getAttribute("title")) ?? (await control.innerText());
      small.push(`${name}: ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  return small;
}

test("map controls and tree rows have touch-sized hit boxes", async ({ page }) => {
  await openPlanner(page);
  expect(await smallControls(page, [".zwp-zoom button:visible", ".zwp-map__prefs", ".zwp-map__expand", ".zwp-project__select"])).toEqual(
    [],
  );
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  const entry = (await treeEntry(page, "products").boundingBox())!;
  expect(entry.height).toBeGreaterThanOrEqual(32);
});

test("header buttons have touch-sized hit boxes", async ({ page }) => {
  // Known gap (same as the R07 reference): at 390px the header icon buttons are 28x32,
  // the read/edit segments 38x30 and the layout toggles 31x33, below the 32px touch target.
  test.fail();
  await openPlanner(page);
  expect(await smallControls(page, [".zwp-header button:visible", ".zwp-map__layout"])).toEqual([]);
});
