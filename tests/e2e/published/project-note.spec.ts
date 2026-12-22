import { details, expect, openPlanner, saveState, setMode, test } from "../support/fixtures.js";
import { openNoteEditor, readProjectJson } from "../support/editing.js";
import { closeProjectNote, editProjectNote, openProjectNote, projectNote, projectNoteButton } from "../support/project-note.js";

test("a published note stays a draft until 完了, then travels as one change", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openPlanner(page);
  await setMode(page, "edit");
  // An unfinished page note is open behind the dialog the whole time.
  await openNoteEditor(page);
  await page.keyboard.insertText("ページの途中");

  await openProjectNote(page);
  await editProjectNote(page);
  await page.keyboard.insertText("## 目的");
  await closeProjectNote(page);
  await expect(details(page).locator(".cm-content")).toContainText("ページの途中");
  await expect(saveState(page)).toHaveText("下書きあり");

  await saveState(page).click();
  const review = page.locator("dialog.zwp-review");
  const drafts = review.locator(".zwp-review__drafts .zwp-review__item");
  await expect(drafts).toHaveCount(2);
  await expect(drafts.first()).toContainText("プロジェクト全体");
  await drafts.first().getByRole("button", { name: "下書きを開く" }).click();
  await expect(review).toBeHidden();
  await expect(projectNote(page).locator(".cm-content")).toBeFocused();
  await expect(projectNote(page).locator(".cm-content")).toHaveText("## 目的");
  await projectNote(page).locator(".zwp-note__done").click();
  await expect(projectNote(page).locator(".zwp-markdown h2")).toHaveText("目的");
  await closeProjectNote(page);

  await expect(saveState(page)).toHaveText("変更 1 件");
  await saveState(page).click();
  const change = review.locator('ul[aria-label="確定した変更"] .zwp-review__item');
  await expect(change).toHaveCount(1);
  await expect(change.locator("strong")).toHaveText("プロジェクト");
  await expect(change.locator("dt")).toHaveText(["ノート"]);
  await review.getByRole("button", { name: "AI に渡す変更をコピー" }).click();
  await expect(review.locator(".zwp-dialog__feedback")).not.toBeEmpty();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(clip.slice(clip.indexOf("{")))).toMatchObject({
    projectChanges: { before: {}, after: { body: "## 目的" } },
    pages: [],
  });
  await page.keyboard.press("Escape");
  await expect(details(page).locator(".cm-content")).toContainText("ページの途中");
  expect(Object.keys(await readProjectJson(page)).slice(0, 3)).toEqual(["version", "name", "body"]);
});

test("each project has its own note, and read mode only shows it", async ({ page }) => {
  await openPlanner(page);
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-note__empty")).toBeVisible();
  await expect(projectNote(page).locator(".zwp-note__hint")).toHaveCount(0);
  await expect(projectNote(page).locator(".zwp-note__quiet")).toHaveCount(0);
  await closeProjectNote(page);

  await setMode(page, "edit");
  await openProjectNote(page);
  await editProjectNote(page);
  await page.keyboard.insertText("最初のプロジェクト");
  await page.keyboard.press("Control+Enter");
  await expect(projectNote(page).locator(".zwp-note__view")).toHaveText("最初のプロジェクト");
  await closeProjectNote(page);

  await page.locator(".zwp-project__select").selectOption("planner/guides.json");
  await expect(projectNoteButton(page)).toHaveAccessibleName("プロジェクトノート");
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-note__empty")).toBeVisible();
  await closeProjectNote(page);
  await page.locator(".zwp-project__select").selectOption("planner/sitemap.json");
  await expect(projectNoteButton(page)).toHaveAccessibleName("プロジェクトノート（記入あり）");
});

test("Esc in the editor asks before discarding and keeps the dialog open", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await openProjectNote(page);
  await editProjectNote(page);
  await page.keyboard.insertText("消える文");
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.keyboard.press("Escape");
  await expect(projectNote(page).locator(".cm-content")).toHaveText("消える文");
  page.once("dialog", (dialog) => void dialog.accept());
  await page.keyboard.press("Escape");
  await expect(projectNote(page).locator(".zwp-note__empty")).toBeVisible();
  await expect(projectNote(page)).toBeVisible();
  // Outside the editor, Esc closes the dialog as usual.
  await page.keyboard.press("Escape");
  await expect(projectNote(page)).toBeHidden();
});

test("with Vim mode on, Esc only leaves insert mode", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await page.getByRole("button", { name: "ユーザー設定" }).click();
  await page.locator(".zwp-prefs__row").filter({ hasText: "Vim モード" }).locator("input").check();
  await page.locator(".zwp-prefs__save").click();

  await openProjectNote(page);
  await editProjectNote(page);
  await page.keyboard.type("iabc");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(projectNote(page).locator(".cm-content")).toHaveText("abc");
  // x deletes the character under the cursor only in normal mode.
  await page.keyboard.type("x");
  await expect(projectNote(page).locator(".cm-content")).toHaveText("ab");
  await expect(projectNote(page)).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the note opens from the site tree's heading and fits the screen", async ({ page }) => {
    await openPlanner(page);
    await expect(projectNoteButton(page)).toBeHidden();
    await setMode(page, "edit");
    await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
    await page.locator(".zwp-tree__note").click();
    await editProjectNote(page);
    await page.keyboard.insertText("スマートフォンのメモ");
    const fits = async () => {
      const box = (await projectNote(page).boundingBox())!;
      return box.x >= 0 && box.x + box.width <= page.viewportSize()!.width;
    };
    expect(await fits()).toBe(true);
    // The save status now takes room in the header, which must not widen the page.
    await page.setViewportSize({ width: 320, height: 640 });
    await expect(saveState(page)).toHaveText("下書きあり");
    expect(await fits()).toBe(true);
    expect(await page.locator(".zwp-header").evaluate((header) => header.scrollWidth - header.clientWidth)).toBe(0);
    await projectNote(page).locator(".zwp-note__done").click();
    await expect(projectNote(page).locator(".zwp-note__view")).toHaveText("スマートフォンのメモ");
  });
});

test("the header keeps its width with the note button", async ({ page }) => {
  await openPlanner(page);
  for (const width of [561, 760, 1050, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(projectNoteButton(page)).toBeVisible();
    await expect(page.locator(".zwp-tree__note")).toBeHidden();
    expect(await page.locator(".zwp-header").evaluate((header) => header.scrollWidth - header.clientWidth)).toBe(0);
  }
  await page.setViewportSize({ width: 560, height: 800 });
  await expect(projectNoteButton(page)).toBeHidden();
});
