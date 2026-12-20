import { join } from "node:path";
import { SITE_ROOT, readJson } from "../support/planner-files.js";
import { details, detailsTitle, expect, mapNode, openPlanner, saveState, test, treeEntry } from "../support/fixtures.js";
import { appendToNote } from "../support/editing.js";

interface Member {
  id: string;
  body?: string;
}
interface FieldNotes {
  root: { children: { id: string; collections?: { id: string; pages: Member[] }[] }[] };
}

const FILE = join(SITE_ROOT, "planner/field-notes.json");
const articles = () => readJson<FieldNotes>(FILE).root.children.find((n) => n.id === "field-notes")!.collections![0].pages;

test("a collection page edit saves to the file and keeps the collection intact", async ({ page }) => {
  await openPlanner(page);
  await page.locator(".zwp-project__select").selectOption("planner/field-notes.json");
  await expect(mapNode(page, "field-notes-articles")).toBeVisible();
  await treeEntry(page, "field-notes-articles").click();
  await page.locator('[data-member-id="fn-0003"]').click();
  await expect(detailsTitle(page)).toHaveText("Field Note 0003: Notes from the Moss");
  await appendToNote(page, "Saved from the planner");
  await expect(saveState(page)).toHaveText("ローカル保存済み");
  await expect.poll(() => articles()[2].body ?? "").toContain("Saved from the planner");
  expect(articles()).toHaveLength(1500);
  expect(articles()[1499].id).toBe("fn-1500");

  await page.reload();
  await expect(details(page).locator(".zwp-note__view")).toContainText("Saved from the planner");
  await expect(details(page).locator(".zwp-details__collection-back")).toContainText("3 / 1,500");
});
