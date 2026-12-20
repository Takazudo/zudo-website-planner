import { expect, openPlanner, test } from "../support/fixtures.js";

test("the header info button opens an about dialog with the logo, name and documentation link", async ({ page }) => {
  await openPlanner(page);
  const button = page.getByRole("button", { name: "zudo-website-planner について" });
  await button.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "このアプリについて" });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".zwp-about__mark")).toBeVisible();
  await expect(dialog.locator(".zwp-about__name")).toHaveText("zudo-website-planner");
  const link = dialog.getByRole("link", { name: /zudo-website-planner\.zudolab\.dev/ });
  await expect(link).toHaveAttribute("href", "https://zudo-website-planner.zudolab.dev/");
  await expect(link).toHaveAttribute("target", "_blank");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(button).toBeFocused();
});
