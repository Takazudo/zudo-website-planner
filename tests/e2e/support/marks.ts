import type { Page } from "@playwright/test";
import { expect, mapNode } from "./fixtures.js";

export const EXAMPLE_LABELS = ["詳細を確認", "独自レイアウト", "コンテンツ不足", "YouTube動画あり"];

export const legendButton = (page: Page) => page.locator(".zwp-map__legend");
export const legendDialog = (page: Page) => page.locator("dialog.zwp-legend");
export const boxTool = (page: Page) => page.locator(".zwp-map__box-tool");
export const bulkBar = (page: Page) => page.locator(".zwp-bulk");
export const bulkChip = (page: Page, label: string) => bulkBar(page).getByRole("checkbox", { name: label });
export const selectedNodes = (page: Page) => page.locator(".zwp-map .zwp-node--chosen, .zwp-map .zwp-spread__page--chosen");
export const markToast = (page: Page) => page.locator(".zwp-toast");

/** Fills an empty legend with the four examples and closes the dialog. */
export async function addExampleMarks(page: Page): Promise<void> {
  await legendButton(page).click();
  await legendDialog(page).getByRole("button", { name: "例から始める" }).click();
  await expect(legendDialog(page).locator(".zwp-legend__row")).toHaveCount(4);
  await page.keyboard.press("Escape");
  await expect(legendDialog(page)).toBeHidden();
}

/** Draws a selection box from just outside the first node to inside the last one. */
export async function boxAround(page: Page, first: string, last: string, options: { release?: boolean } = {}): Promise<void> {
  const from = (await mapNode(page, first).boundingBox())!;
  const to = (await mapNode(page, last).boundingBox())!;
  await page.mouse.move(from.x - 8, from.y - 6);
  await page.mouse.down();
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.move(to.x + to.width - 20, to.y + to.height - 6, { steps: 4 });
  if (options.release !== false) await page.mouse.up();
}
