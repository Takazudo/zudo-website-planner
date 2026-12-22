import { SITEMAP_FILE, readJson } from "../support/planner-files.js";
import { expect, openPlanner, saveState, test, treeEntry } from "../support/fixtures.js";
import { findNode, type ProjectJson } from "../support/editing.js";
import { paletteQuery, runCommand } from "../support/palette.js";
import { addExampleMarks, boxAround, boxTool, legendButton, legendDialog } from "../support/marks.js";

const disk = () => readJson<ProjectJson>(SITEMAP_FILE);
const diskMarks = (id: string) => findNode(disk(), id).marks;
const LEVEL = ["about", "products", "brands", "notes", "guides", "support"];

test("marks and the legend are saved to the file, one request per change", async ({ page }) => {
  await openPlanner(page);
  await addExampleMarks(page);
  await expect(saveState(page)).toHaveText("ローカル保存済み");
  await expect.poll(() => (disk().settings as { marks?: unknown[] }).marks?.length).toBe(4);

  let patches = 0;
  page.on("request", (request) => {
    if (request.method() === "PATCH") patches++;
  });
  await boxTool(page).click();
  await boxAround(page, LEVEL[0]!, LEVEL.at(-1)!);
  await page.keyboard.press("2");
  await expect.poll(() => LEVEL.map((id) => (diskMarks(id) as string[] | undefined)?.length)).toEqual(LEVEL.map(() => 1));
  expect(patches).toBe(1);

  await page.reload();
  await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(6);

  // Deleting a used mark cleans every page in the same write.
  await legendButton(page).click();
  await legendDialog(page).getByRole("button", { name: "凡例を編集" }).click();
  const row = legendDialog(page).locator(".zwp-legend__edit").nth(1);
  await row.getByRole("button", { name: "マークを削除" }).click();
  await row.getByRole("button", { name: "削除する" }).click();
  patches = 0;
  await legendDialog(page).getByRole("button", { name: "凡例を保存" }).click();
  await expect.poll(() => LEVEL.filter((id) => "marks" in findNode(disk(), id))).toEqual([]);
  expect(patches).toBe(1);

  await page.locator(".zwp-toast").getByRole("button", { name: "元に戻す" }).click();
  await expect.poll(() => LEVEL.filter((id) => "marks" in findNode(disk(), id))).toEqual(LEVEL);
  await expect(page.locator(".zwp-map .zwp-node--marked")).toHaveCount(6);
  await expect(treeEntry(page, "about").locator("xpath=..").locator(".zwp-mark-dots i")).toHaveCount(1);
});

test("a mark set from the command palette is saved to the file", async ({ page }) => {
  await openPlanner(page);
  await addExampleMarks(page);
  await runCommand(page, "mark", "マークを付ける");
  await paletteQuery(page).fill("独自");
  await page.keyboard.press("Enter");
  await expect.poll(() => diskMarks("products")).toEqual(["layout"]);
  await runCommand(page, "undo", "元に戻す");
  await expect.poll(() => diskMarks("products")).toBeUndefined();
});
