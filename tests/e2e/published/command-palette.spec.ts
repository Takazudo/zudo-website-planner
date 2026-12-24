import type { Page } from "@playwright/test";
import { openNoteEditor } from "../support/editing.js";
import {
  camera,
  detailsTitle,
  expect,
  GUIDES,
  mapNode,
  mapWorld,
  openPlanner,
  projectSelect,
  saveState,
  setMode,
  test,
  treeEntry,
  treeQuery,
} from "../support/fixtures.js";
import { addExampleMarks, legendDialog, markToast } from "../support/marks.js";
import { activeRow, openPalette, palette, paletteButton, paletteQuery, paletteRows, runCommand } from "../support/palette.js";

const heading = (page: Page) => page.locator(".zwp-palette__group");
const htmlTheme = (page: Page) => page.locator("html");

test("opens by key and by button, closes by key, Escape and backdrop, and gives the focus back", async ({ page }) => {
  await openPlanner(page);
  await treeEntry(page, "products").focus();
  await openPalette(page);
  await expect(heading(page)).toHaveText(["移動", "マップ", "表示", "編集", "開く"]);
  await page.keyboard.press("Control+k");
  await expect(palette(page)).toBeHidden();
  await expect(treeEntry(page, "products")).toBeFocused();

  await paletteButton(page).click();
  await expect(paletteQuery(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
  await expect(paletteButton(page)).toBeFocused();

  await openPalette(page);
  await page.mouse.click(5, 500);
  await expect(palette(page)).toBeHidden();
});

test("reopening before the browser reports the close keeps the palette open", async ({ page }) => {
  await openPlanner(page);
  await openPalette(page);
  await page.evaluate(() => {
    const press = (init: KeyboardEventInit) =>
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    press({ key: "Escape" });
    press({ key: "k", ctrlKey: true });
    // The close event of the first dialog arrives in a later task.
    return new Promise((resolve) => document.querySelector(".zwp-palette")!.addEventListener("close", () => setTimeout(resolve)));
  });
  await expect(paletteQuery(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
});

test("every command of the palette is there in edit mode", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await openPalette(page);
  const ids = await paletteRows(page).evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.command));
  // The fixture's first project has no collections, so the two commands for them are left out.
  expect(ids).toEqual([
    ...["go.page", "go.project", "go.search"],
    ...["map.horizontal", "map.vertical", "map.fit", "map.zoom-in", "map.zoom-out", "map.zoom-reset", "map.unfold", "map.fold"],
    ...["map.narrow", "map.widen", "map.paths", "map.short-names", "map.full-names"],
    ...["view.tree", "view.details", "view.dock-float", "view.dock-right", "view.dock-bottom", "view.dock-minimized"],
    ...["view.theme-light", "view.theme-dark", "view.theme-system"],
    ...["edit.read-mode", "edit.edit-mode", "edit.box", "edit.mark", "edit.clear", "edit.undo", "edit.redo"],
    ...["open.legend", "open.note", "open.changes", "open.data", "open.preferences", "open.fields", "open.about"],
  ]);
});

test("the arrows wrap around, Home and End jump, and the active row is announced", async ({ page }) => {
  await openPlanner(page);
  await openPalette(page);
  await expect(activeRow(page)).toContainText("ページへ移動");
  await page.keyboard.press("ArrowUp");
  await expect(activeRow(page)).toContainText("このアプリについて");
  await expect(activeRow(page)).toBeInViewport();
  expect(await paletteQuery(page).getAttribute("aria-activedescendant")).toBe(await activeRow(page).getAttribute("id"));
  await page.keyboard.press("ArrowDown");
  await expect(activeRow(page)).toContainText("ページへ移動");
  await page.keyboard.press("End");
  await expect(activeRow(page)).toContainText("このアプリについて");
  await page.keyboard.press("Home");
  await expect(activeRow(page)).toContainText("ページへ移動");

  await paletteQuery(page).fill("dark");
  await expect(paletteRows(page)).toHaveCount(1);
  await expect(palette(page).getByRole("status")).toHaveText("1 件");
  await paletteQuery(page).fill("zzz");
  await expect(paletteRows(page)).toHaveCount(0);
  await expect(palette(page).getByRole("status")).toHaveText("一致する項目がありません");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toBeVisible();
});

test("runs commands of every group and remembers them", async ({ page }) => {
  await openPlanner(page);
  await runCommand(page, "縦型", "縦型レイアウト");
  await expect(mapWorld(page)).toHaveClass(/zwp-map__world--vertical/);

  const before = await camera(page);
  await runCommand(page, "zoom in", "拡大");
  await expect.poll(() => camera(page)).not.toBe(before);

  await runCommand(page, "theme dark", "テーマ: ダーク");
  await expect(htmlTheme(page)).toHaveAttribute("data-theme", "dark");

  await runCommand(page, "編集モード", "編集モード");
  await expect(htmlTheme(page)).toHaveAttribute("data-zwp-mode", "edit");

  await runCommand(page, "下に固定", "ページ詳細: 下に固定");
  await expect(page.locator("#zwp-details")).toHaveAttribute("data-zwp-dock", "bottom");

  await runCommand(page, "ツリーを検索", "サイトツリーを検索");
  await expect(treeQuery(page)).toBeFocused();

  await openPalette(page);
  await expect(heading(page).first()).toHaveText("最近使ったコマンド");
  await expect(palette(page).getByRole("group", { name: "最近使ったコマンド" }).getByRole("option")).toHaveText([
    /サイトツリーを検索/,
    /下に固定/,
    /編集モード/,
    /ダーク/,
    /拡大/,
  ]);
});

test("a command opens each dialog", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  for (const [query, name, dialog] of [
    ["凡例", "凡例", "dialog.zwp-legend"],
    ["project note", "プロジェクトノート", "dialog.zwp-project-note"],
    ["json", "データ（JSON）", "dialog.zwp-data"],
    ["ユーザー設定", "ユーザー設定", "dialog.zwp-prefs"],
    ["プロパティ設定", "プロパティ設定", "dialog.zwp-fields"],
    ["about", "このアプリについて", "dialog.zwp-about"],
  ] as const) {
    await runCommand(page, query, name);
    await expect(page.locator(dialog)).toBeVisible();
    await expect(palette(page)).toBeHidden();
    // Another dialog keeps the palette away.
    await page.keyboard.press("Control+k");
    await expect(palette(page)).toBeHidden();
    await page.locator(dialog).getByRole("button", { name: "閉じる" }).click();
    await expect(page.locator(dialog)).toBeHidden();
  }
});

test("finds a page in its own list; Escape and Backspace go back one level", async ({ page }) => {
  await openPlanner(page);
  await openPalette(page);
  await paletteQuery(page).fill("page");
  await page.keyboard.press("Enter");
  await expect(heading(page)).toHaveText("ページへ移動");
  await expect(paletteQuery(page)).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(paletteQuery(page)).toHaveValue("page");
  await expect(palette(page)).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(heading(page)).toHaveText("ページへ移動");
  await page.keyboard.press("Backspace");
  await expect(paletteQuery(page)).toHaveValue("page");
  await page.keyboard.press("Enter");
  await palette(page).getByRole("button", { name: "コマンドの一覧に戻る" }).click();
  await expect(paletteQuery(page)).toBeFocused();
  await expect(paletteQuery(page)).toHaveValue("page");

  await page.keyboard.press("Enter");
  await paletteQuery(page).fill("/guides/");
  await expect(activeRow(page)).toContainText("/guides/");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toBeHidden();
  await expect(detailsTitle(page)).toHaveText("ガイド");
  await expect(mapNode(page, "guides")).toBeInViewport();
});

test("the Enter that confirms an IME conversion runs nothing", async ({ page }) => {
  await openPlanner(page);
  await openPalette(page);
  await paletteQuery(page).fill("ダーク");
  // Chromium marks the key as composing; Safari sends it after the composition with key code 229.
  for (const init of [{ isComposing: true }, { keyCode: 229 }])
    await paletteQuery(page).evaluate(
      (input, extra) => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...extra })),
      init,
    );
  await expect(palette(page)).toBeVisible();
  await expect(htmlTheme(page)).toHaveAttribute("data-theme", "light");
  await page.keyboard.press("Enter");
  await expect(htmlTheme(page)).toHaveAttribute("data-theme", "dark");
});

for (const vim of [false, true])
  test(`opens over the note editor and returns to it, Vim mode ${vim ? "on" : "off"}`, async ({ page }) => {
    await page.addInitScript((on) => localStorage.setItem("zudo-website-planner:editor:v1", JSON.stringify({ vim: on })), vim);
    await openPlanner(page);
    await setMode(page, "edit");
    await openNoteEditor(page);
    await expect(page.locator(".zwp-note .cm-vim-panel, .zwp-note .cm-fat-cursor")).toHaveCount(vim ? 1 : 0);
    if (vim) await page.keyboard.press("i");
    await openPalette(page);
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();
    await expect(page.locator(".zwp-note .cm-content")).toBeFocused();
    await page.keyboard.type("typed after");
    await expect(page.locator(".zwp-note .cm-content")).toContainText("typed after");
  });

test("closing the palette gives the note editor its text selection back at once", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await openNoteEditor(page);
  await openPalette(page);
  // Checked in the same task: the editor repairs the selection itself a moment later, and keys typed until then were lost.
  const selected = await palette(page).evaluate((dialog: HTMLDialogElement) => {
    dialog.close();
    return document.activeElement!.contains(getSelection()!.anchorNode);
  });
  expect(selected).toBe(true);
});

test("reading dims the edit commands with a reason, and choosing one does nothing", async ({ page }) => {
  await openPlanner(page);
  await openPalette(page);
  await paletteQuery(page).fill("範囲選択");
  await expect(activeRow(page)).toContainText("編集モードで使えます");
  await expect(activeRow(page)).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Enter");
  // Forced, because Playwright waits for an aria-disabled element to become enabled.
  await activeRow(page).click({ force: true });
  await expect(palette(page)).toBeVisible();
});

test("marks the selected page and takes it back", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await addExampleMarks(page);
  await openPalette(page);
  await paletteQuery(page).fill("マークを付ける");
  await page.keyboard.press("Enter");
  await expect(paletteRows(page)).toHaveCount(4);
  await paletteQuery(page).fill("独自");
  await page.keyboard.press("Enter");
  await expect(markToast(page)).toContainText("「独自レイアウト」を付けました");
  await expect(mapNode(page, "products")).toHaveClass(/zwp-node--marked/);
  await runCommand(page, "undo", "元に戻す");
  await expect(mapNode(page, "products")).not.toHaveClass(/zwp-node--marked/);
  await expect(legendDialog(page)).toBeHidden();
});

test("switching the project asks about an unconfirmed draft and updates the header", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await openNoteEditor(page);
  await page.keyboard.type("draft");
  const switchTo = async (accept: boolean) => {
    await runCommand(page, "switch project", "プロジェクトを切り替え");
    await paletteQuery(page).fill("guides");
    page.once("dialog", (dialog) => void (accept ? dialog.accept() : dialog.dismiss()));
    await page.keyboard.press("Enter");
    await expect(palette(page)).toBeHidden();
  };
  await switchTo(false);
  await expect(projectSelect(page)).toHaveValue("planner/sitemap.json");
  await switchTo(true);
  await expect(projectSelect(page)).toHaveValue(GUIDES);
});

test("Escape in the palette leaves the open display settings alone", async ({ page }) => {
  await openPlanner(page);
  await page.getByRole("button", { name: "表示設定" }).click();
  await openPalette(page);
  await page.keyboard.press("Escape");
  await expect(palette(page)).toBeHidden();
  await expect(page.locator("#zwp-map-settings")).toBeVisible();
});

/** Checks the header in both modes and with unsaved changes. */
async function expectHeaderToFit(page: Page, widths: number[]) {
  const check = async () => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await expect(paletteButton(page)).toBeInViewport({ ratio: 1 });
      const extra = await page
        .locator(".zwp-header")
        .evaluate((header) => [header.scrollWidth - header.clientWidth, document.documentElement.scrollWidth - window.innerWidth]);
      expect(extra, `at ${width}px`).toEqual([0, 0]);
    }
  };
  await check();
  await setMode(page, "edit");
  await check();
  await addExampleMarks(page);
  await expect(saveState(page)).toHaveText("変更 1 件");
  await check();
}

test("the header fits every width, with and without unsaved changes", async ({ page }) => {
  await openPlanner(page);
  await expectHeaderToFit(page, [320, 390, 560, 561, 760, 1050, 1440]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });

  test("the palette fills the width, has rows to tap and opens the dialog of the hidden info button", async ({ page }) => {
    await openPlanner(page);
    await expect(page.locator(".zwp-about-button")).toBeHidden();
    await paletteButton(page).tap();
    const box = (await palette(page).boundingBox())!;
    expect([box.x, box.width]).toEqual([0, 390]);
    for (const height of await paletteRows(page).evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height)))
      expect(height).toBeGreaterThanOrEqual(44);
    await expect(palette(page).getByRole("option", { name: "最小化" })).toContainText("画面が狭いときは使えません");
    await paletteQuery(page).fill("アプリ");
    await paletteRows(page).first().tap();
    await expect(page.getByRole("dialog", { name: "このアプリについて" })).toBeVisible();
  });

  test("the header fits with its larger touch targets", async ({ page }) => {
    await openPlanner(page);
    await expectHeaderToFit(page, [320, 360, 380, 381, 390, 560]);
  });
});
