import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

export const projectNote = (page: Page) => page.locator("dialog.zwp-project-note");
export const projectNoteButton = (page: Page) => page.locator(".zwp-header__note");

export async function openProjectNote(page: Page): Promise<void> {
  await projectNoteButton(page).click();
  await expect(projectNote(page)).toBeVisible();
}

/** Opens the editor inside the dialog and waits until CodeMirror has focus. */
export async function editProjectNote(page: Page): Promise<void> {
  await projectNote(page).locator(".zwp-note__quiet").click();
  await expect(projectNote(page).locator(".cm-content")).toBeFocused();
}

export async function closeProjectNote(page: Page): Promise<void> {
  await projectNote(page).getByRole("button", { name: "閉じる" }).click();
  await expect(projectNote(page)).toBeHidden();
}
