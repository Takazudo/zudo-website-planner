import type { Locator, Page } from "@playwright/test";
import { details, displaySettingsButton, expect, mapNode, openPlanner, setMode, test, treeEntry } from "../support/fixtures.js";
import { addExampleMarks, bulkBar, legendButton, legendDialog, markToast } from "../support/marks.js";

const cornersOf = (surface: Locator) =>
  surface.evaluate((element) => {
    const style = getComputedStyle(element);
    return [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius];
  });

const SQUARE = ["0px", "0px", "0px", "0px"];
const button = (page: Page, name: string) => page.getByRole("button", { name });

// The rule: only something you press is round. The button check proves that the styles are loaded.
test("dialogs and floating surfaces are square, buttons are round", async ({ page }) => {
  await openPlanner(page);
  await setMode(page, "edit");
  await addExampleMarks(page);
  await treeEntry(page, "about").click();
  await treeEntry(page, "brands").click({ modifiers: ["Shift"] });
  await expect(bulkBar(page)).toBeVisible();
  await bulkBar(page).getByRole("menuitemcheckbox").or(bulkBar(page).getByRole("checkbox")).first().click();
  await expect(markToast(page)).toBeVisible();
  expect(await cornersOf(bulkBar(page)), "bulk bar").toEqual(SQUARE);
  expect(await cornersOf(markToast(page)), "toast").toEqual(SQUARE);
  await page.keyboard.press("Escape");
  await treeEntry(page, "products").click();

  const dialogs: [string, Locator, string][] = [
    ["review", page.locator(".zwp-save-state"), "zwp-review"],
    ["data", button(page, "データ"), "zwp-data"],
    ["preferences", button(page, "ユーザー設定"), "zwp-prefs"],
    ["theme", page.locator(".zwp-theme-button"), "zwp-theme-dialog"],
    ["about", page.locator(".zwp-about-button"), "zwp-about"],
    ["legend", legendButton(page), "zwp-legend"],
    ["project note", page.locator(".zwp-header__note"), "zwp-project-note"],
    ["property settings", button(page, "プロパティ設定"), "zwp-fields"],
    ["icon picker", button(page, "ページのアイコンを変更"), "zwp-icon-picker"],
  ];
  for (const [name, opener, className] of dialogs) {
    await opener.click();
    const dialog = page.locator(`dialog.${className}`);
    await expect(dialog, name).toBeVisible();
    await expect(dialog, name).toHaveClass(/(^| )zwp-dialog( |$)/);
    expect(await cornersOf(dialog), name).toEqual(SQUARE);
    expect(await cornersOf(dialog.locator(".zwp-dialog__head button")), `${name}: close button`).not.toEqual(SQUARE);
    await page.keyboard.press("Escape");
    await expect(dialog, name).toBeHidden();
  }
  await expect(legendDialog(page)).toBeHidden();

  await displaySettingsButton(page).click();
  expect(await cornersOf(page.locator(".zwp-map-settings")), "display settings").toEqual(SQUARE);
  await page.keyboard.press("Escape");

  await page.keyboard.press("Alt+1");
  await expect(details(page)).toHaveAttribute("data-zwp-dock", "float");
  expect(await cornersOf(details(page)), "floating details").toEqual(SQUARE);
  expect(await cornersOf(page.locator(".zwp-map__toolbar")), "map toolbar").toEqual(SQUARE);
  expect(await cornersOf(mapNode(page, "products")), "page card").not.toEqual(SQUARE);
});
