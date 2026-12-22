import type { CDPSession, Page } from "@playwright/test";
import { camera, details, detailsTitle, expect, mapNode, openPlanner, setMode, test, treeEntry } from "../support/fixtures.js";
import { applyProjectJson, findNode, openNoteEditor, readProjectJson } from "../support/editing.js";
import {
  addExampleMarks,
  boxAround,
  boxTool,
  bulkBar,
  bulkChip,
  EXAMPLE_LABELS,
  legendButton,
  legendDialog,
  markToast,
  selectedNodes,
} from "../support/marks.js";

// The first level of the fixture map, top to bottom.
const LEVEL = ["about", "products", "brands", "notes", "guides", "support", "ref"];

async function openForMarks(page: Page) {
  await openPlanner(page);
  await setMode(page, "edit");
  await addExampleMarks(page);
}

const marksOf = async (page: Page, id: string) => findNode(await readProjectJson(page), id).marks;
const legendRow = (page: Page, label: string) => legendDialog(page).locator(".zwp-legend__row").filter({ hasText: label });

test.describe("color marks", () => {
  test("box-selected pages are marked in one step, with mixed states and one undo", async ({ page }) => {
    await openForMarks(page);
    await boxTool(page).click();
    await boxAround(page, "about", "support", { release: false });
    // The preview counts and rings what a release selects; the selection itself has not changed yet.
    await expect(page.locator(".zwp-map__tally")).toHaveText("6 ページ");
    await expect(page.locator(".zwp-map__hit")).toHaveCount(6);
    await expect(bulkBar(page)).toBeHidden();
    await page.mouse.up();
    await expect(page.locator(".zwp-map__tally")).toBeHidden();
    await expect(selectedNodes(page)).toHaveCount(6);
    await expect(bulkBar(page)).toContainText("6 ページ");
    await expect(details(page)).toContainText("6 ページを選択中");

    await bulkChip(page, "詳細を確認").click();
    await expect(markToast(page)).toContainText("6 ページに「詳細を確認」を付けました");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(6);
    await expect(bulkChip(page, "詳細を確認")).toHaveAttribute("aria-checked", "true");

    // Adding an unmarked page to the selection makes the state mixed; the chip then completes it.
    await mapNode(page, "ref")
      .locator(".zwp-node__card")
      .click({ modifiers: ["Shift"] });
    await expect(selectedNodes(page)).toHaveCount(7);
    await expect(bulkChip(page, "詳細を確認")).toHaveAttribute("aria-checked", "mixed");
    await page.keyboard.press("1");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(7);
    await page.keyboard.press("Control+z");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(6);
    await page.keyboard.press("Control+z");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(0);
    await page.keyboard.press("Control+Shift+z");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(6);
    await markToast(page).waitFor();

    // Escape: selection first, then the tool.
    await page.keyboard.press("Escape");
    await expect(selectedNodes(page)).toHaveCount(1);
    await expect(boxTool(page)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    await expect(boxTool(page)).toHaveAttribute("aria-pressed", "false");
  });

  test("marks appear in the copied changes and the note survives an undo", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openForMarks(page);
    await treeEntry(page, "about").click();
    await details(page).getByRole("checkbox", { name: "独自レイアウト" }).click();
    await openNoteEditor(page);
    await page.keyboard.type("undo test ");
    // Typing in a field keeps its own undo and never toggles marks.
    await page.keyboard.type("12");
    await page.locator(".zwp-note__done").click();
    await expect(details(page).getByRole("checkbox", { name: "詳細を確認" })).toHaveAttribute("aria-checked", "false");
    expect(await marksOf(page, "about")).toHaveLength(1);

    await page.locator(".zwp-save-state").click();
    const review = page.locator("dialog.zwp-review");
    await expect(review).toContainText("マーク定義");
    await expect(review).toContainText("独自レイアウト");
    await page.keyboard.press("Escape");

    await page.locator(".zwp-map__surface").focus();
    await page.keyboard.press("Control+z");
    const project = await readProjectJson(page);
    expect(findNode(project, "about").marks).toBeUndefined();
    expect(findNode(project, "about").body).toContain("undo test 12");
  });

  test("a legend edit swaps colors, validates names, removes a used mark and undoes both", async ({ page }) => {
    await openForMarks(page);
    await treeEntry(page, "about").click();
    await page.keyboard.press("1");
    await page.keyboard.press("2");
    expect(await marksOf(page, "about")).toHaveLength(2);

    await legendButton(page).click();
    const dialog = legendDialog(page);
    await expect(dialog.locator(".zwp-legend__count")).toHaveText(["1", "1", "0", "0"]);
    await dialog.getByRole("button", { name: "凡例を編集" }).click();
    const rows = dialog.locator(".zwp-legend__edit");
    await expect(rows.first().locator("input")).toBeFocused();

    await rows.first().locator("input").fill("独自レイアウト");
    await dialog.getByRole("button", { name: "凡例を保存" }).click();
    await expect(dialog.locator(".zwp-legend__error")).toContainText("重複");
    await rows.first().locator("input").fill("");
    await dialog.getByRole("button", { name: "凡例を保存" }).click();
    await expect(dialog.locator(".zwp-legend__error")).toContainText("入力してください");
    await rows.first().locator("input").fill("要確認");

    await rows
      .first()
      .getByRole("button", { name: /色を選ぶ/ })
      .click();
    await rows.first().locator('[data-color="green"]').click();
    await expect(rows.nth(1).getByRole("button", { name: /色を選ぶ/ })).toHaveAccessibleName("色を選ぶ（黄）");

    await rows.nth(1).getByRole("button", { name: "マークを削除" }).click();
    await expect(rows.nth(1).locator(".zwp-legend__confirm")).toContainText("1 ページで使われています");
    await rows.nth(1).getByRole("button", { name: "削除する" }).click();
    await expect(rows).toHaveCount(3);
    await dialog.getByRole("button", { name: "凡例を保存" }).click();
    await expect(dialog).toBeHidden();

    const saved = await readProjectJson(page);
    const legend = (saved.settings as { marks: { id: string; color: string; label: string }[] }).marks;
    expect(legend.map((mark) => mark.label)).toEqual(["要確認", "コンテンツ不足", "YouTube動画あり"]);
    expect(legend[0]!.color).toBe("green");
    expect(findNode(saved, "about").marks).toEqual([legend[0]!.id]);

    await page.locator(".zwp-map__surface").focus();
    await page.keyboard.press("Control+z");
    const undone = await readProjectJson(page);
    expect((undone.settings as { marks: { label: string }[] }).marks.map((mark) => mark.label)).toEqual(EXAMPLE_LABELS);
    expect(findNode(undone, "about").marks).toHaveLength(2);
  });

  test("highlighting fades other nodes, shows in the toolbar and opens folded matches", async ({ page }) => {
    await openForMarks(page);
    await treeEntry(page, "warranty").click();
    await page.keyboard.press("1");
    await treeEntry(page, "about").click();
    await page.keyboard.press("1");
    await mapNode(page, "support").locator(".zwp-node__toggle").click();
    await expect(mapNode(page, "warranty")).toHaveCount(0);
    await expect(mapNode(page, "support").locator(".zwp-node__hidden-marks")).toHaveText("1");

    await legendButton(page).click();
    await legendRow(page, "詳細を確認").click();
    await expect(legendDialog(page)).toContainText("2 ページを強調中。1 は折りたたみ中");
    await page.keyboard.press("Escape");
    await expect(legendButton(page)).toContainText("強調中");
    await expect(mapNode(page, "brands")).toHaveClass(/zwp-node--dim/);
    await expect(mapNode(page, "about")).not.toHaveClass(/zwp-node--dim/);
    await expect(mapNode(page, "support")).not.toHaveClass(/zwp-node--dim/);

    await legendButton(page).click();
    await legendDialog(page).getByRole("button", { name: "開いて表示" }).click();
    await expect(mapNode(page, "warranty")).toBeVisible();
    await expect(mapNode(page, "support")).toHaveClass(/zwp-node--dim/);
    await page.getByRole("button", { name: "強調を解除" }).click();
    await expect(page.locator(".zwp-node--dim")).toHaveCount(0);
    await expect(legendButton(page)).toContainText("凡例");

    await legendButton(page).click();
    await legendRow(page, "詳細を確認").click();
    await legendDialog(page).getByRole("button", { name: "すべて選択" }).click();
    await expect(selectedNodes(page)).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(page.locator(".zwp-node--dim")).not.toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".zwp-node--dim")).toHaveCount(0);
  });

  test("dragging pans without the tool; Shift draws a box; Escape cancels; Space and the middle button pan with it", async ({ page }) => {
    await openForMarks(page);
    await page.getByRole("button", { name: "全体を表示" }).click();
    const start = await camera(page);
    await boxAround(page, "about", "brands");
    expect(await camera(page)).not.toBe(start);
    await expect(selectedNodes(page)).toHaveCount(1);
    await page.getByRole("button", { name: "全体を表示" }).click();

    await page.keyboard.down("Shift");
    await boxAround(page, "brands", "notes");
    await page.keyboard.up("Shift");
    // Shift adds to the page that was already selected.
    await expect(selectedNodes(page)).toHaveCount(3);

    await page.keyboard.press("v");
    await expect(boxTool(page)).toHaveAttribute("aria-pressed", "true");
    await boxAround(page, "about", "guides", { release: false });
    await expect(page.locator(".zwp-map__hit")).toHaveCount(5);
    await page.keyboard.press("Escape");
    await expect(page.locator(".zwp-map__hit")).toHaveCount(0);
    await page.mouse.up();
    await expect(selectedNodes(page)).toHaveCount(3);
    await expect(boxTool(page)).toHaveAttribute("aria-pressed", "true");

    const drag = async (button: "left" | "middle") => {
      const before = await camera(page);
      await page.mouse.move(700, 600);
      await page.mouse.down({ button });
      await page.mouse.move(740, 560, { steps: 3 });
      await page.mouse.up({ button });
      expect(await camera(page)).not.toBe(before);
      await expect(selectedNodes(page)).toHaveCount(3);
    };
    await drag("middle");
    await page.locator(".zwp-map__surface").focus();
    await page.keyboard.down("Space");
    await drag("left");
    await page.keyboard.up("Space");

    // A clicked card does not keep the focus, so Space still pans.
    await mapNode(page, "ref")
      .locator(".zwp-node__card")
      .click({ modifiers: ["Shift"] });
    await mapNode(page, "ref")
      .locator(".zwp-node__card")
      .click({ modifiers: ["Shift"] });
    await page.keyboard.down("Space");
    await drag("left");
    await page.keyboard.up("Space");
    // A missed click while adding keeps the selection.
    await page.keyboard.down("Control");
    await page.mouse.click(340, 640);
    await page.keyboard.up("Control");
    await expect(selectedNodes(page)).toHaveCount(3);

    // An empty click with the tool on returns to one selected page.
    await page.mouse.click(340, 640);
    await expect(selectedNodes(page)).toHaveCount(1);
  });

  test("Shift+click works in the tree, and 下層も選択 adds folded pages", async ({ page }) => {
    await openForMarks(page);
    await treeEntry(page, "brands").click({ modifiers: ["Shift"] });
    await expect(bulkBar(page)).toContainText("2 ページ");
    await mapNode(page, "brands").locator(".zwp-node__toggle").click();
    await details(page).getByRole("button", { name: "下層も選択" }).click();
    await expect(bulkBar(page)).toContainText("9 ページ");
    await expect(bulkBar(page)).toContainText("折りたたみ中");
    await page.locator(".zwp-tree__query").fill("サポート");
    await page.locator('.zwp-tree__row--result .zwp-tree__entry[data-tree-entry="support"]').click({ modifiers: ["Shift"] });
    await expect(bulkBar(page)).toContainText("10 ページ");
    await expect(page.locator(".zwp-tree__row--result.zwp-tree__row--active")).toHaveCount(1);
    await bulkBar(page).getByRole("button", { name: "選択を解除" }).click();
    await expect(bulkBar(page)).toBeHidden();
  });

  test("read mode shows marks and highlighting without any way to edit", async ({ page }) => {
    await openForMarks(page);
    await boxTool(page).click();
    await boxAround(page, "about", "products");
    await page.keyboard.press("3");
    await setMode(page, "read");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(2);
    await expect(selectedNodes(page)).toHaveCount(1);
    await expect(boxTool(page)).toBeHidden();
    await expect(bulkBar(page)).toBeHidden();
    await expect(details(page).locator("[role=checkbox]")).toHaveCount(0);
    await expect(details(page).locator(".zwp-mark-chip--static")).toHaveText(["コンテンツ不足"]);
    await page.locator(".zwp-map__surface").focus();
    await page.keyboard.press("1");
    await page.keyboard.press("v");
    await page.keyboard.press("Control+z");
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(2);

    await legendButton(page).click();
    await expect(legendDialog(page).getByRole("button", { name: "凡例を編集" })).toBeHidden();
    await legendRow(page, "コンテンツ不足").click();
    await expect(legendDialog(page).getByRole("button", { name: "すべて選択" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(page.locator(".zwp-node--dim")).not.toHaveCount(0);
    // Back in edit mode only the primary page is selected.
    await setMode(page, "edit");
    await expect(selectedNodes(page)).toHaveCount(1);
  });

  test("the eye in the legend takes a color off the map and brings it back", async ({ page }) => {
    await openForMarks(page);
    await boxTool(page).click();
    await boxAround(page, "about", "products");
    await page.keyboard.press("1");
    await page.keyboard.press("3");
    await setMode(page, "read");
    const about = mapNode(page, "about");
    await expect(about.locator(".zwp-mark-bar i")).toHaveCount(2);

    const eye = (label: string) => legendDialog(page).getByRole("button", { name: "「" + label + "」の色をマップに表示" });
    await legendButton(page).click();
    await expect(eye("詳細を確認")).toHaveAttribute("aria-pressed", "true");
    await eye("詳細を確認").click();
    await expect(eye("詳細を確認")).toHaveAttribute("aria-pressed", "false");
    await expect(legendRow(page, "詳細を確認")).toHaveAttribute("aria-pressed", "false");
    await expect(about.locator(".zwp-mark-bar i")).toHaveCount(1);
    await eye("コンテンツ不足").click();
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(0);
    await expect(legendButton(page).locator(".zwp-mark-dots i")).toHaveCount(2);
    await page.keyboard.press("Escape");
    await expect(details(page).locator(".zwp-mark-chip--static")).toHaveCount(2);

    await legendButton(page).click();
    await eye("コンテンツ不足").click();
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(2);
  });

  test("a spread collection is marked by its header and tiles, and listed in the changes", async ({ page }) => {
    await openPlanner(page);
    await page.locator(".zwp-project__select").selectOption("planner/field-notes.json");
    await setMode(page, "edit");
    await addExampleMarks(page);
    const collection = mapNode(page, "field-notes-articles");
    await collection.locator(".zwp-node__card").click();
    await page.keyboard.press("4");
    await expect(collection).toHaveClass(/zwp-node--marked/);
    await collection.locator(".zwp-node__toggle--spread").click();
    const tile = (id: string) => page.locator(`.zwp-spread__page[data-member-id="${id}"]`);
    await tile("fn-0003").click();
    await tile("fn-0004").click({ modifiers: ["Shift"] });
    await expect(selectedNodes(page)).toHaveCount(2);
    await page.keyboard.press("1");
    await expect(page.locator(".zwp-spread__page--marked")).toHaveCount(2);
    await collection.locator(".zwp-node__toggle--spread").click();
    await expect(collection.locator(".zwp-node__hidden-marks")).toHaveText("2");
    await page.locator(".zwp-save-state").click();
    await expect(page.locator("dialog.zwp-review")).toContainText("Articles");
    await expect(page.locator("dialog.zwp-review")).toContainText("YouTube動画あり");
  });

  test("a file with an undefined mark is refused and names the page", async ({ page }) => {
    await openForMarks(page);
    const project = await readProjectJson(page);
    findNode(project, "about").marks = ["nope"];
    await page.getByRole("button", { name: "データ" }).click();
    const dialog = page.locator("dialog.zwp-data");
    await dialog.locator(".zwp-data__source").fill(JSON.stringify(project));
    await dialog.getByRole("button", { name: "マップに反映" }).click();
    await expect(dialog).toContainText("nope");
    await expect(dialog).toContainText("about");
  });

  test("マーク名を表示 prints names on nodes and keeps cards apart", async ({ page }) => {
    await openForMarks(page);
    await boxTool(page).click();
    await boxAround(page, "about", "ref");
    for (const key of ["1", "2", "3", "4"]) await page.keyboard.press(key);
    await page.locator(".zwp-map__prefs").click();
    await page.getByRole("checkbox", { name: "マーク名を表示" }).check();
    await expect(mapNode(page, "about").locator(".zwp-mark-names")).toContainText("YouTube動画あり");
    await expect(async () => {
      const boxes = await Promise.all(LEVEL.map(async (id) => (await mapNode(page, id).boundingBox())!));
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.y).toBeGreaterThan(boxes[i - 1]!.y + boxes[i - 1]!.height);
    }).toPass();
    await page.reload();
    await expect(page.locator(".zwp-map [data-node-id]").first()).toBeVisible();
    await page.locator(".zwp-map__prefs").click();
    await expect(page.getByRole("checkbox", { name: "マーク名を表示" })).toBeChecked();
  });
});

test.describe("color marks on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  const touch = (client: CDPSession, type: string, points: { x: number; y: number }[]) =>
    client.send("Input.dispatchTouchEvent", {
      type: type as "touchStart",
      touchPoints: points.map((point, id) => ({ ...point, id })),
    });

  test("one finger draws a box with the tool on, two fingers still zoom, and nothing scrolls sideways", async ({ page }) => {
    await openForMarks(page);
    await boxTool(page).tap();
    const client = await page.context().newCDPSession(page);
    const about = (await mapNode(page, "about").boundingBox())!;
    const brands = (await mapNode(page, "brands").boundingBox())!;
    const from = { x: about.x - 8, y: about.y - 5 };
    await touch(client, "touchStart", [from]);
    await touch(client, "touchMove", [{ x: from.x + 60, y: from.y + 40 }]);
    await touch(client, "touchMove", [{ x: brands.x + 80, y: brands.y + 30 }]);
    // The three pages and the three open children of 商品一覧.
    await expect(page.locator(".zwp-map__hit")).toHaveCount(6);
    // Hold still before lifting: Chrome swallows the tap that follows a fling.
    await page.waitForTimeout(200);
    await touch(client, "touchMove", [{ x: brands.x + 81, y: brands.y + 30 }]);
    await touch(client, "touchEnd", []);
    await expect(selectedNodes(page)).toHaveCount(6);
    await expect(bulkBar(page)).toBeVisible();
    await bulkChip(page, "コンテンツ不足").tap();
    await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(6);
    // The drawer stays closed while pages are picked on the map.
    await expect(details(page)).toBeHidden();

    // A second finger turns a started box into a pinch.
    const before = await camera(page);
    await touch(client, "touchStart", [{ x: 150, y: 300 }]);
    await touch(client, "touchMove", [{ x: 180, y: 330 }]);
    await touch(client, "touchStart", [
      { x: 180, y: 330 },
      { x: 250, y: 400 },
    ]);
    await touch(client, "touchMove", [
      { x: 150, y: 300 },
      { x: 290, y: 440 },
    ]);
    await touch(client, "touchEnd", []);
    await expect(page.locator(".zwp-map__box")).toBeHidden();
    await expect(selectedNodes(page)).toHaveCount(6);
    expect(await camera(page)).not.toBe(before);

    await legendButton(page).tap();
    await legendDialog(page).getByRole("button", { name: "凡例を編集" }).tap();
    await legendDialog(page).locator(".zwp-legend__edit").nth(2).getByRole("button", { name: "マークを削除" }).tap();
    for (const selector of [".zwp-legend .zwp-details-modal__body", "html"])
      expect(await page.locator(selector).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("the toolbar fits the screen with eight marks and a highlight", async ({ page }) => {
    await openPlanner(page);
    await setMode(page, "edit");
    const project = await readProjectJson(page);
    const colors = ["red", "yellow", "green", "teal", "blue", "purple", "pink", "gray"];
    project.settings = { ...(project.settings as object), marks: colors.map((color) => ({ id: color, color, label: "マーク " + color })) };
    findNode(project, "about").marks = colors;
    await applyProjectJson(page, project);
    const fits = async () => {
      const box = (await page.locator(".zwp-map__toolbar").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    };
    await fits();
    await legendButton(page).tap();
    for (const color of colors) await legendRow(page, color).tap();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "強調を解除" })).toBeVisible();
    await fits();
  });
});

test("plain clicks still select one page and show its details", async ({ page }) => {
  await openForMarks(page);
  await boxTool(page).click();
  await mapNode(page, "guides").locator(".zwp-node__card").click();
  await expect(detailsTitle(page)).toHaveText("ガイド");
  await expect(selectedNodes(page)).toHaveCount(1);
  await expect(bulkBar(page)).toContainText("1 ページ");
});
