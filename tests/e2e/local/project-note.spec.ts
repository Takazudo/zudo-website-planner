import { SITEMAP_FILE, readJson } from "../support/planner-files.js";
import { expect, openPlanner, saveState, setMode, test } from "../support/fixtures.js";
import type { ProjectJson } from "../support/editing.js";
import { closeProjectNote, editProjectNote, openProjectNote, projectNote, projectNoteButton } from "../support/project-note.js";

const disk = () => readJson<ProjectJson>(SITEMAP_FILE);

test("a project note is saved as body after the name, survives a reload and can be cleared", async ({ page }) => {
  await openPlanner(page);
  await expect(projectNoteButton(page)).toHaveAccessibleName("プロジェクトノート");
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-note__empty")).toHaveText("ノートはまだありません");
  await expect(projectNote(page).locator(".zwp-note__hint")).toHaveText("このプロジェクトの目的や TODO などを書けます");
  await editProjectNote(page);
  await page.keyboard.insertText("## 目的\n\n- [ ] 最初の TODO");
  await projectNote(page).locator(".zwp-note__done").click();
  await expect(projectNote(page).locator(".zwp-markdown h2")).toHaveText("目的");
  await expect(saveState(page)).toHaveText("ローカル保存済み");
  expect(disk().body).toBe("## 目的\n\n- [ ] 最初の TODO");
  expect(Object.keys(disk()).slice(0, 3)).toEqual(["version", "name", "body"]);

  await page.reload();
  await expect(projectNoteButton(page)).toHaveAccessibleName("プロジェクトノート（記入あり）");
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-markdown input[type=checkbox]")).toHaveCount(1);

  await editProjectNote(page);
  await page.keyboard.press("Control+a");
  await page.keyboard.press("Delete");
  await projectNote(page).locator(".zwp-note__done").click();
  await expect(projectNote(page).locator(".zwp-note__empty")).toBeVisible();
  await expect.poll(() => "body" in disk()).toBe(false);
  await expect(projectNoteButton(page)).toHaveAccessibleName("プロジェクトノート");
});

test("closing the dialog saves text that autosave was waiting for", async ({ page }) => {
  await openPlanner(page);
  await openProjectNote(page);
  await editProjectNote(page);
  await page.keyboard.insertText("閉じる直前");
  await closeProjectNote(page);
  await expect.poll(() => disk().body).toBe("閉じる直前");
  await expect(saveState(page)).toHaveText("ローカル保存済み");
  // The editing session ended with the dialog.
  await setMode(page, "read");
  await openProjectNote(page);
  await expect(projectNote(page).locator(".zwp-note__view")).toHaveText("閉じる直前");
  await expect(projectNote(page).locator(".zwp-note__quiet")).toHaveCount(0);
});
