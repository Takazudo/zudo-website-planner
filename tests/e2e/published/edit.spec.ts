import { readFileSync } from "node:fs";
import { details, detailsTitle, expect, mapNode, openPlanner, saveState, setMode, test, treeEntry } from "../support/fixtures.js";
import {
  appendToNote,
  applyProjectJson,
  chooseIcon,
  editSelectProperty,
  findNode,
  openNoteEditor,
  readProjectJson,
  type ProjectJson,
} from "../support/editing.js";

test.beforeEach(async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
});

// State 9: icon picker search, assign, clear and unknown ids.
test.describe("icon picker", () => {
  test("searches in Japanese and English, assigns and clears the icon", async ({ page }) => {
    await page.getByRole("button", { name: "ページのアイコンを変更" }).click();
    const picker = page.locator("dialog.zwp-icon-picker");
    await expect(picker).toBeVisible();
    await expect(picker.locator(".zwp-icon-picker__grid button[aria-pressed='true']")).toHaveAttribute("title", /\/ package$/);
    const search = picker.getByRole("searchbox", { name: "アイコンを検索" });
    const titles = () =>
      picker.locator(".zwp-icon-picker__grid button").evaluateAll((buttons) => buttons.map((b) => b.getAttribute("title")));

    await search.fill("ホーム");
    expect(await titles()).toContain("ホーム / home");
    await search.fill("house");
    expect(await titles()).toContain("ホーム / home");
    await search.fill("zzzz-nothing");
    await expect(picker.locator(".zwp-icon-picker__empty")).toBeVisible();

    await search.fill("house");
    await picker.locator('.zwp-icon-picker__grid button[title$="/ home"]').click();
    await expect(picker).toBeHidden();
    await expect(mapNode(page, "products").locator(".zwp-node__icon")).toHaveCount(1);
    expect(findNode(await readProjectJson(page), "products").icon).toBe("home");

    await page.getByRole("button", { name: "ページのアイコンを変更" }).click();
    await picker.getByRole("button", { name: "アイコンなし" }).click();
    await expect(picker).toBeHidden();
    await expect(details(page).locator(".zwp-details__icon-add")).toBeVisible();
    await expect(mapNode(page, "products").locator(".zwp-node__icon")).toHaveCount(0);
    const products = findNode(await readProjectJson(page), "products");
    expect(products).not.toHaveProperty("icon");
  });

  test("an unknown icon id renders no icon and keeps its value", async ({ page }) => {
    const project = await readProjectJson(page);
    findNode(project, "products").icon = "zzz-not-installed";
    await applyProjectJson(page, project);

    await expect(detailsTitle(page)).toHaveText("商品一覧");
    await expect(details(page).locator(".zwp-details__unknown-icon code")).toHaveText("zzz-not-installed");
    await expect(details(page).locator(".zwp-details__title-icon")).toHaveCount(0);
    await expect(mapNode(page, "products").locator(".zwp-node__icon")).toHaveCount(0);
    await expect(treeEntry(page, "products").locator(".zwp-tree__icon")).toHaveCount(0);
    await page.getByRole("button", { name: "ページのアイコンを変更" }).click();
    await expect(page.locator(".zwp-icon-picker__info")).toContainText("zzz-not-installed（未登録）");
    await page.keyboard.press("Escape");
    expect(findNode(await readProjectJson(page), "products").icon).toBe("zzz-not-installed");
  });
});

// State 11: published edits stay in the tab and are handed to AI or downloaded.
test("published edits are counted, reviewed, reverted, copied for AI and downloaded", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const state = saveState(page);
  await expect(state).toHaveText("このタブのみ");
  await expect(state).toBeDisabled();

  await appendToNote(page, "\n\nE2E で追記したノート");
  await expect(state).toHaveText("変更 1 件");
  await editSelectProperty(page, "ページ種別", "ガイド記事");
  await expect(details(page).locator(".zwp-prop").first()).toContainText("ガイド記事");
  await expect(state).toHaveText("変更 1 件");

  await treeEntry(page, "about").click();
  await expect(detailsTitle(page)).toHaveText("Takazudo Modularについて");
  await chooseIcon(page, "star", "star");
  await expect(state).toHaveText("変更 2 件");

  await state.click();
  const review = page.locator("dialog.zwp-review");
  await expect(review).toBeVisible();
  const items = review.locator(".zwp-review__item");
  await expect(items).toHaveCount(2);
  const products = items.filter({ hasText: "商品一覧" });
  await expect(products.locator(".zwp-review__path")).toHaveText("/products/");
  await expect(products.locator("dt")).toHaveText(["ノート", "プロパティ"]);
  const about = items.filter({ hasText: "Takazudo Modularについて" });
  await expect(about.locator(".zwp-review__path")).toHaveText("/s/about/");
  await expect(about.locator("dt")).toHaveText(["アイコン"]);
  await expect(about.locator(".zwp-review__before")).toHaveText("info");
  await expect(about.locator(".zwp-review__after")).toHaveText("star");
  await page.keyboard.press("Escape");
  await expect(review).toBeHidden();

  // Reverting a page to its original value removes it from the count.
  await chooseIcon(page, "info", "info");
  await expect(state).toHaveText("変更 1 件");

  await state.click();
  await expect(items).toHaveCount(1);
  await review.getByRole("button", { name: "AI に渡す変更をコピー" }).click();
  await expect(review.locator(".zwp-dialog__feedback")).not.toBeEmpty();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toContain("zudo-website-planner/changes-v1");
  const changes = JSON.parse(clip.slice(clip.indexOf("{")));
  expect(changes.pages.map((p: { id: string }) => p.id)).toEqual(["products"]);
  expect(clip.slice(0, clip.indexOf("{")).trim().length, "instructions precede the JSON").toBeGreaterThan(20);

  const [download] = await Promise.all([page.waitForEvent("download"), review.getByRole("button", { name: "JSON を保存" }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.json$/);
  const saved = JSON.parse(readFileSync((await download.path())!, "utf8")) as ProjectJson;
  const node = findNode(saved, "products");
  expect(node.body).toContain("E2E で追記したノート");
  expect(node.props?.find((p) => p.key === "pageType")?.value).toBe("ガイド記事");
  expect(findNode(saved, "about").icon).toBe("info");
  await page.keyboard.press("Escape");

  // Leaving with unsaved in-tab work asks for confirmation.
  const dialog = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const prompt = await dialog;
  expect(prompt.type()).toBe("beforeunload");
  await prompt.dismiss();
});

test("no beforeunload warning without changes", async ({ page }) => {
  let prompted = false;
  page.on("dialog", (dialog) => {
    prompted = true;
    void dialog.dismiss();
  });
  await page.close({ runBeforeUnload: true });
  expect(prompted).toBe(false);
});

// State 13: a page without icon, note and properties renders its empty states.
test("a page with no icon, note or properties shows empty states", async ({ page }) => {
  const project = await readProjectJson(page);
  const bare = findNode(project, "oxi-one");
  delete bare.icon;
  delete bare.body;
  delete bare.props;
  await applyProjectJson(page, project);
  await treeEntry(page, "oxi-one").click();

  await expect(detailsTitle(page)).toHaveText("OXI Instruments: OXI ONE MKII");
  await expect(details(page).locator(".zwp-details__icon-add")).toBeVisible();
  await expect(details(page).locator(".zwp-note__empty")).toHaveText("ノートはまだありません");
  await expect(details(page).getByText("プロパティはまだありません")).toBeVisible();
  await expect(details(page).locator(".zwp-prop")).toHaveCount(0);
  await expect(details(page).locator(".zwp-details__child")).toHaveCount(0);
  await expect(mapNode(page, "oxi-one").locator(".zwp-node__icon")).toHaveCount(0);

  await setMode(page, "read");
  await expect(details(page).locator(".zwp-note__empty")).toBeVisible();
  await expect(details(page).getByText("プロパティはまだありません")).toBeVisible();
});

test("note editor commits on 完了 and cancels on キャンセル", async ({ page }) => {
  const before = await details(page).locator(".zwp-note__view").innerText();
  await openNoteEditor(page);
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" 破棄する");
  // キャンセル asks before discarding typed text; dismissing keeps the editor open.
  page.once("dialog", (dialog) => void dialog.dismiss());
  await page.locator(".zwp-note__cancel").click();
  await expect(page.locator(".zwp-note__cancel")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.locator(".zwp-note__cancel").click();
  await expect(details(page).locator(".zwp-note__view")).toHaveText(before);
  await expect(saveState(page)).toHaveText("このタブのみ");
});

test("the project switcher shows a renamed project", async ({ page }) => {
  const project = await readProjectJson(page);
  project.name = "名前を変更したサイト";
  await applyProjectJson(page, project);
  await expect(page).toHaveTitle("名前を変更したサイト · zudo-website-planner");
  await expect(page.locator(".zwp-project__select option:checked")).toHaveText("名前を変更したサイト", { timeout: 2_000 });
});
