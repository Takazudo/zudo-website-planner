import { details, detailsTitle, expect, openPlanner, saveState, test } from "../support/fixtures.js";

// State 2: the local dev server opens in edit mode with typed properties and Markdown editable.
test("local mode shows typed properties and Markdown with edit controls", async ({ page }) => {
  await openPlanner(page);
  await expect(page.locator(".zwp-mode button[title='編集モード']")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("html")).toHaveAttribute("data-zwp-mode", "edit");
  await expect(saveState(page)).toHaveText("ローカル保存済み");
  await expect(detailsTitle(page)).toHaveText("商品一覧");

  const props = details(page).locator(".zwp-prop");
  await expect(props).toHaveCount(3);
  await expect(props.nth(0).locator(".zwp-prop__key")).toHaveText("ページ種別");
  await expect(props.nth(0).locator(".zwp-prop__chip")).toHaveText("一覧ページ");
  await expect(props.nth(1).locator(".zwp-prop__chip")).toHaveText("レビュー中");
  await expect(props.nth(2).locator(".zwp-prop__url")).toHaveAttribute("rel", "noopener noreferrer");
  for (const label of ["ページ種別", "ステータス", "プロトタイプURL"])
    await expect(page.getByRole("button", { name: `${label}を編集` }).first()).toBeVisible();
  await expect(details(page).locator(".zwp-props__add")).toBeVisible();
  await expect(page.getByRole("button", { name: "プロパティ設定" })).toBeVisible();
  await expect(page.getByRole("button", { name: "ページのアイコンを変更" })).toBeVisible();

  // Markdown is rendered as HTML and opens in the editor.
  const view = details(page).locator(".zwp-note__view");
  await expect(view.locator("p, ul, h1, h2, h3, h4").first()).toBeVisible();
  await page
    .locator(".zwp-note__quiet")
    .filter({ hasText: /^編集$/ })
    .click();
  const editor = page.locator(".zwp-note .cm-content");
  await expect(editor).toBeFocused();
  await expect(editor).toHaveAttribute("contenteditable", "true");
  await page.keyboard.press("Escape");
  await expect(view).toBeVisible();

  // The property form offers the typed control for a select definition.
  await page.getByRole("button", { name: "ページ種別を編集" }).first().click();
  const options = await page.locator(".zwp-prop-form__value select option").allInnerTexts();
  expect(options).toContain("ガイド記事");
  await page.keyboard.press("Escape");
  await expect(page.locator(".zwp-prop-form")).toBeHidden();
});
