import type { Page } from "@playwright/test";
import { expect } from "./fixtures.js";

export const palette = (page: Page) => page.getByRole("dialog", { name: "コマンドパレット" });
export const paletteButton = (page: Page) => page.getByRole("button", { name: "コマンドパレット" });
export const paletteQuery = (page: Page) => palette(page).getByRole("combobox");
export const paletteRows = (page: Page) => palette(page).getByRole("option");
export const activeRow = (page: Page) => palette(page).getByRole("option", { selected: true });

export async function openPalette(page: Page): Promise<void> {
  await page.keyboard.press("Control+k");
  await expect(paletteQuery(page)).toBeFocused();
}

/** Opens the palette and runs the first command found for the text, which must have the given name. */
export async function runCommand(page: Page, query: string, name: string): Promise<void> {
  await openPalette(page);
  await paletteQuery(page).fill(query);
  await expect(activeRow(page)).toContainText(name);
  await page.keyboard.press("Enter");
}
