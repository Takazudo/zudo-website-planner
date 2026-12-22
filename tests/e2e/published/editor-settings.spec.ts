import type { Page } from "@playwright/test";
import { expect, openPlanner, setMode, test } from "../support/fixtures.js";
import { openNoteEditor } from "../support/editing.js";

const KEY = "zudo-website-planner:editor:v1";
const fontSize = (page: Page, selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).fontSize);
const stored = (page: Page) => page.evaluate((key) => localStorage.getItem(key), KEY);

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "ユーザー設定" }).click();
  const dialog = page.locator("dialog.zwp-prefs");
  await expect(dialog.locator(".zwp-prefs__sample .cm-content")).toBeVisible();
  return dialog;
}

async function bumpSize(page: Page, steps: number) {
  await page.locator("input[name=size]").focus();
  for (let i = 0; i < steps; i++) await page.keyboard.press("ArrowRight");
}

// State 10: editor preferences preview live, persist per browser and reset to the app defaults.
test("editor settings preview live, save, persist across reload and reset to app defaults", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await openNoteEditor(page);
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("15px");

  let dialog = await openSettings(page);
  await bumpSize(page, 3);
  await expect(dialog.locator("input[name=size] + output")).toHaveText("18");
  expect(await fontSize(page, ".zwp-prefs__sample .cm-content")).toBe("18px");
  await dialog.locator("input[name=numbers]").check();
  await expect(dialog.locator(".zwp-prefs__sample .cm-lineNumbers")).toHaveCount(1);
  // The note editor only changes on save.
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("15px");

  await dialog.locator(".zwp-prefs__save").click();
  await expect(dialog).toBeHidden();
  expect(JSON.parse((await stored(page))!)).toEqual({ size: 18, numbers: true });
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("18px");
  await expect(page.locator(".zwp-note .cm-lineNumbers")).toHaveCount(1);
  await page.locator(".zwp-note__cancel").click();

  await page.reload();
  await expect(page.locator(".zwp-header")).toBeVisible();
  await setMode(page, "edit");
  await openNoteEditor(page);
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("18px");
  dialog = await openSettings(page);
  await expect(dialog.locator("input[name=size]")).toHaveValue("18");
  await expect(dialog.locator("input[name=numbers]")).toBeChecked();

  await dialog.getByRole("button", { name: "アプリの初期値に戻す" }).click();
  await expect(dialog.locator("input[name=size]")).toHaveValue("15");
  await expect(dialog.locator("input[name=numbers]")).not.toBeChecked();
  await dialog.locator(".zwp-prefs__save").click();
  expect(await stored(page)).toBeNull();
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("15px");
});

test("cancel discards unsaved preference changes", async ({ page }) => {
  await openPlanner(page);
  const dialog = await openSettings(page);
  await bumpSize(page, 2);
  await dialog.getByRole("button", { name: "キャンセル" }).click();
  await expect(dialog).toBeHidden();
  expect(await stored(page)).toBeNull();
  await openSettings(page);
  await expect(dialog.locator("input[name=size]")).toHaveValue("15");
});

test("corrupted or invalid stored preferences are ignored", async ({ page }) => {
  await page.addInitScript((key) => {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, "{not json");
  }, KEY);
  await openPlanner(page);
  await setMode(page, "edit");
  await openNoteEditor(page);
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("15px");

  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ size: 99, family: "comic", delay: 7, allowEdit: false })), KEY);
  await page.reload();
  await setMode(page, "edit");
  // Stored preferences can never revoke the edit permission.
  await openNoteEditor(page);
  expect(await fontSize(page, ".zwp-note .cm-content")).toBe("15px");
  const dialog = await openSettings(page);
  await expect(dialog.locator("input[name=size]")).toHaveValue("15");
  await expect(dialog.locator("select[name=family]")).toHaveValue("mono");
});
