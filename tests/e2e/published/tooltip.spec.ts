import type { Locator, Page } from "@playwright/test";
import { displaySettingsButton, expect, layoutButton, mapNode, openPlanner, setMode, test, treeEntry } from "../support/fixtures.js";
import { addExampleMarks } from "../support/marks.js";

const tip = (page: Page) => page.getByRole("tooltip");
const foldAll = (page: Page) => page.locator(".zwp-map__expand");
const zoomOut = (page: Page) => page.getByRole("button", { name: "縮小" });
const boxOf = async (locator: Locator) => (await locator.boundingBox())!;

/** Rests the pointer on the product name, which has no tip. */
const leave = (page: Page) => page.locator(".zwp-brand").hover();

test("a control explains itself on hover, and the text follows its state", async ({ page }) => {
  await openPlanner(page);
  await foldAll(page).hover();
  await expect(tip(page)).toHaveText("マップをすべて展開");
  const control = await boxOf(foldAll(page));
  const shown = await boxOf(tip(page));
  expect(shown.y).toBeGreaterThanOrEqual(control.y + control.height);
  expect(Math.abs(shown.x + shown.width / 2 - (control.x + control.width / 2))).toBeLessThanOrEqual(1);

  await leave(page);
  await expect(tip(page)).toBeHidden();

  // Pressing hides the tip, and it stays away until the pointer comes back.
  await foldAll(page).hover();
  await expect(tip(page)).toBeVisible();
  await page.mouse.down();
  await expect(tip(page)).toBeHidden();
  await page.mouse.up();
  await leave(page);
  await foldAll(page).hover();
  await expect(tip(page)).toHaveText("マップを折りたたむ");
});

test("the keyboard shows the tip at once, with the shortcut and a description", async ({ page }) => {
  await openPlanner(page);
  await zoomOut(page).focus();
  await page.keyboard.press("Tab");
  await expect(tip(page)).toHaveText("100%に戻す");
  await expect(page.locator(".zwp-zoom__scale")).toHaveAccessibleDescription("100%に戻す");
  await page.keyboard.press("Shift+Tab");
  await expect(tip(page)).toHaveText("縮小-");
  await expect(tip(page).locator("kbd")).toHaveText("-");
  // The tip repeats the name, so it is not announced a second time.
  await expect(zoomOut(page)).toHaveAccessibleDescription("");
  await expect(page.locator(".zwp-zoom__scale")).toHaveAccessibleDescription("");

  // The keyboard presses a control while its tip is open: the text changes in place.
  await foldAll(page).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(tip(page)).toHaveText("マップをすべて展開");
  await page.keyboard.press("Enter");
  await expect(tip(page)).toHaveText("マップを折りたたむ");
  await page.keyboard.press("Escape");
  await expect(tip(page)).toBeHidden();
});

test("a tip inside a dialog is drawn above it and leaves with it", async ({ page }) => {
  await openPlanner(page);
  await page.locator(".zwp-theme-button").click();
  const dialog = page.locator("dialog.zwp-theme-dialog");
  const close = dialog.getByRole("button", { name: "閉じる" });
  await close.hover();
  await expect(tip(page)).toHaveText("閉じるEsc");
  // An open dialog makes the tip inert, so elementFromPoint skips it. Its pixels tell whether it is on top.
  const control = await boxOf(close);
  const shown = await boxOf(tip(page));
  const clip = { x: control.x + control.width / 2 - 8, y: shown.y + 2, width: 16, height: shown.height - 4 };
  const withTip = await page.screenshot({ clip });
  await dialog.getByRole("heading").hover();
  await expect(tip(page)).toBeHidden();
  expect(withTip.equals(await page.screenshot({ clip }))).toBe(false);
  await close.hover();
  await expect(tip(page)).toBeVisible();

  // Escape hides the tip and still closes the dialog. The focus returns without opening another tip.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(tip(page)).toBeHidden();
  await expect(page.locator(".zwp-theme-button")).toBeFocused();
  await expect(tip(page)).toBeHidden();
});

test("wheel, drag and a disappearing control hide the tip", async ({ page }) => {
  await openPlanner(page);
  const card = mapNode(page, "about").locator(".zwp-node__card");
  await card.hover();
  await expect(tip(page)).toContainText("/about/");
  await page.mouse.wheel(0, 40);
  await expect(tip(page)).toBeHidden();

  await leave(page);
  await card.hover();
  await expect(tip(page)).toBeVisible();
  const { x, y } = await boxOf(card);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 60, { steps: 4 });
  await expect(tip(page)).toBeHidden();
  await page.mouse.up();

  await setMode(page, "edit");
  await page.locator(".zwp-map__box-tool").hover();
  await expect(tip(page)).toContainText("ドラッグでページをまとめて選択");
  await page
    .locator(".zwp-mode button")
    .first()
    .evaluate((button: HTMLElement) => button.click());
  await expect(page.locator(".zwp-map__box-tool")).toBeHidden();
  await expect(tip(page)).toBeHidden();
});

test("the pointer can move onto the tip", async ({ page }) => {
  await openPlanner(page);
  await displaySettingsButton(page).hover();
  await expect(tip(page)).toBeVisible();
  const { x, y, width, height } = await boxOf(tip(page));
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 6 });
  // Longer than the time a tip stays after the pointer left both.
  await page.waitForTimeout(400);
  await expect(tip(page)).toHaveText("ノードの幅や名前の表示を変える");
});

test("tips stay inside the window and also explain disabled controls", async ({ page }) => {
  await openPlanner(page);
  const view = page.viewportSize()!;
  const inside = async () => {
    const box = await boxOf(tip(page));
    expect(box.x).toBeGreaterThanOrEqual(8);
    expect(box.y).toBeGreaterThanOrEqual(8);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width - 8);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height - 8);
  };
  await page.getByRole("button", { name: "ページ詳細の表示切替" }).hover();
  await expect(tip(page)).toHaveText("ページ詳細を閉じる");
  await inside();
  await leave(page);
  await zoomOut(page).hover();
  await expect(tip(page)).toBeVisible();
  await inside();
  expect((await boxOf(tip(page))).y).toBeLessThan((await boxOf(zoomOut(page))).y);

  await setMode(page, "edit");
  await addExampleMarks(page);
  await page.locator(".zwp-map__legend").click();
  await page.getByRole("button", { name: "凡例を編集" }).last().click();
  const up = page.locator(".zwp-legend__edit").first().getByRole("button", { name: "上へ" });
  await expect(up).toBeDisabled();
  await up.hover({ force: true });
  await expect(tip(page)).toHaveText("上へ");
});

test("every control without visible text has a name and a tip", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await addExampleMarks(page);
  await treeEntry(page, "about").click();
  await treeEntry(page, "products").click({ modifiers: ["Shift"] });
  const lacking = () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>(".zwp-root button")]
        .filter((button) => button.checkVisibility() && !button.innerText.trim())
        .filter((button) => !button.dataset.zwpTip || !button.getAttribute("aria-label"))
        .map((button) => button.outerHTML.slice(0, 160)),
    );
  expect(await lacking()).toEqual([]);
  await page.keyboard.press("Escape");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(layoutButton(page, "横型")).toBeVisible();
    expect(await lacking(), `at ${width}px`).toEqual([]);
  }
  expect(await page.locator(".zwp-root [title]").count()).toBe(0);
});

test.describe("touch", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("never opens a tip", async ({ page }) => {
    await openPlanner(page);
    const before = (await foldAll(page).getAttribute("aria-label"))!;
    await foldAll(page).tap();
    // Longer than the delay of a tip.
    await page.waitForTimeout(600);
    await expect(foldAll(page)).not.toHaveAccessibleName(before);
    await expect(tip(page)).toBeHidden();
  });
});
