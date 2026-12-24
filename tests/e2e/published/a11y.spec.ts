import { createRequire } from "node:module";
import type { AxeResults } from "axe-core";
import type { Page } from "@playwright/test";
import { details, expect, mapNode, openPlanner, setMode, test } from "../support/fixtures.js";
import { legendButton, legendDialog } from "../support/marks.js";
import { openPalette, palette } from "../support/palette.js";

const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");

/** Every violation as one readable line per element. */
async function violations(page: Page): Promise<string[]> {
  const { violations } = await page.evaluate(
    () =>
      (window as unknown as { axe: { run(context: Document, options: object): Promise<AxeResults> } }).axe.run(document, {
        resultTypes: ["violations"],
        rules: {
          // Map cards have a short name on purpose: reading out the URL and the badges on every card would bury the page names.
          "label-content-name-mismatch": { enabled: false },
        },
      }),
    undefined,
  );
  return violations.flatMap(({ id, nodes }) => nodes.map((node) => `${id}: ${node.target.join(" ")} — ${node.failureSummary}`));
}

for (const theme of ["light", "dark"] as const) {
  test(`axe finds no accessibility problem in the main views, ${theme}`, async ({ page }) => {
    // Colors are measured, so transitions must not leave a half-faded text behind.
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await openPlanner(page);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await page.addScriptTag({ path: AXE });
    const check = async (view: string) => expect.soft(await violations(page), view).toEqual([]);

    await check("page selected");

    await setMode(page, "edit");
    await check("editing");

    await mapNode(page, "brands").click({ modifiers: ["Shift"] });
    await expect(details(page).getByRole("heading", { level: 1 })).toHaveText("2 ページを選択中");
    await check("several pages selected");

    await openPalette(page);
    await check("command palette");
    await page.keyboard.press("Escape");
    await expect(palette(page)).toBeHidden();

    await legendButton(page).click();
    await expect(legendDialog(page)).toBeVisible();
    await check("legend");
    await page.keyboard.press("Escape");
    await expect(legendDialog(page)).toBeHidden();

    await page.getByRole("button", { name: "データ", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "サイトマップデータ" })).toBeVisible();
    await check("data");
  });
}
