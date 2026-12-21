import { expect, openPlanner, test } from "../support/fixtures.js";

const html = (page: import("@playwright/test").Page) => page.locator("html");
const storedPreference = (page: import("@playwright/test").Page) => page.evaluate(() => localStorage.getItem("zudo-website-planner:theme"));

test("the theme menu offers light, dark and system, defaulting to system", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openPlanner(page);
  await expect(html(page)).toHaveAttribute("data-theme", "dark");

  const button = page.getByRole("button", { name: "表示テーマ: システム" });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "表示テーマ" });
  await expect(dialog).toBeVisible();
  const group = dialog.getByRole("radiogroup", { name: "カラースキーム" });
  await expect(group.getByRole("radio")).toHaveText(["ライト", "ダーク", "システム"]);
  const system = group.getByRole("radio", { name: "システム" });
  await expect(system).toHaveAttribute("aria-checked", "true");
  await expect(system).toBeFocused();
  await expect(dialog).toContainText("現在: ダーク");

  await group.getByRole("radio", { name: "ライト" }).click();
  await expect(html(page)).toHaveAttribute("data-theme", "light");
  expect(await storedPreference(page)).toBe('"light"');

  // Arrow keys move the selection and wrap around.
  await page.keyboard.press("ArrowLeft");
  await expect(group.getByRole("radio", { name: "システム" })).toBeFocused();
  await expect(group.getByRole("radio", { name: "システム" })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(group.getByRole("radio", { name: "ダーク" })).toHaveAttribute("aria-checked", "true");
  await expect(html(page)).toHaveAttribute("data-theme", "dark");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: "表示テーマ: ダーク" })).toBeFocused();
});

test("the system preference follows device changes and survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openPlanner(page);
  await page.getByRole("button", { name: /^表示テーマ/ }).click();
  await page.getByRole("radio", { name: "システム" }).click();
  expect(await storedPreference(page)).toBe('"system"');
  await expect(html(page)).toHaveAttribute("data-theme", "light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("dialog", { name: "表示テーマ" })).toContainText("現在: ダーク");

  await page.reload();
  await expect(html(page)).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "表示テーマ: システム" })).toBeVisible();
});

test("an explicit choice ignores device changes", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await openPlanner(page);
  await page.getByRole("button", { name: /^表示テーマ/ }).click();
  await page.getByRole("radio", { name: "ライト" }).click();
  await page.emulateMedia({ colorScheme: "light" });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html(page)).toHaveAttribute("data-theme", "light");
});
