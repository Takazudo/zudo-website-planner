import type { Locator, Page } from "@playwright/test";
import { expect } from "@playwright/test";

/** Opens the Markdown note editor of the selected page and waits until CodeMirror has focus. */
export async function openNoteEditor(page: Page): Promise<void> {
  await page
    .locator(".zwp-note__quiet")
    .filter({ hasText: /^(編集|下書きを再開)$/ })
    .click();
  await expect(page.locator(".zwp-note .cm-content")).toBeFocused();
}

export async function appendToNote(page: Page, text: string): Promise<void> {
  await openNoteEditor(page);
  await page.keyboard.press("Control+End");
  await page.keyboard.type(text);
  await page.locator(".zwp-note__done").click();
  await expect(page.locator(".zwp-note__view")).toContainText(text.trim());
}

/** Changes a select-type property through its edit form. */
export async function editSelectProperty(page: Page, label: string, value: string): Promise<void> {
  await page
    .getByRole("button", { name: `${label}を編集` })
    .first()
    .click();
  const form = page.locator(".zwp-prop-form");
  await expect(form).toBeVisible();
  await form.locator(".zwp-prop-form__value select").selectOption(value);
  await form.locator("button[type=submit]").click();
  await expect(form).toBeHidden();
}

/** One icon of the picker by its zudo-icons id; the visible label is not unique across subjects. */
export const iconChoice = (picker: Locator, id: string) => picker.locator(`button[data-icon-id="${id}"]`);

export async function chooseIcon(page: Page, search: string, id: string): Promise<void> {
  await page.getByRole("button", { name: "ページのアイコンを変更" }).click();
  const picker = page.locator("dialog.zwp-icon-picker");
  await expect(picker).toBeVisible();
  await picker.getByRole("searchbox", { name: "アイコンを検索" }).fill(search);
  await iconChoice(picker, id).click();
  await expect(picker).toBeHidden();
}

/** Reads the active project JSON from the データ dialog. */
export async function readProjectJson(page: Page): Promise<ProjectJson> {
  await page.getByRole("button", { name: "データ" }).click();
  const source = page.locator("dialog.zwp-data .zwp-data__source");
  await expect(source).toBeVisible();
  const text = await source.inputValue();
  await page.keyboard.press("Escape");
  await expect(source).toBeHidden();
  return JSON.parse(text) as ProjectJson;
}

/** Replaces the active project through the データ dialog (edit mode). */
export async function applyProjectJson(page: Page, project: ProjectJson): Promise<void> {
  await page.getByRole("button", { name: "データ" }).click();
  const dialog = page.locator("dialog.zwp-data");
  await dialog.locator(".zwp-data__source").fill(JSON.stringify(project, null, 2));
  page.once("dialog", (confirm) => void confirm.accept());
  await dialog.getByRole("button", { name: "マップに反映" }).click();
  await expect(dialog).toBeHidden();
}

export interface ProjectNode {
  id: string;
  title: string;
  path: string;
  icon?: string;
  body?: string;
  props?: { key: string; value: unknown }[];
  children?: ProjectNode[];
  [key: string]: unknown;
}

export interface ProjectJson {
  name: string;
  root: ProjectNode;
  [key: string]: unknown;
}

export function findNode(project: ProjectJson, id: string): ProjectNode {
  const walk = (node: ProjectNode): ProjectNode | undefined => (node.id === id ? node : node.children?.map(walk).find(Boolean));
  const found = walk(project.root);
  if (!found) throw new Error(`node ${id} not found`);
  return found;
}
