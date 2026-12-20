import { details, detailsTitle, expect, mapNode, openPlanner, test, treeEntry } from "../support/fixtures.js";

// State 1: the published build opens in read mode with the whole tree and no edit affordances.
test.describe("published read mode", () => {
  test("shows the full tree and the selected page details without any edit controls", async ({ page, pageErrors }) => {
    const apiRequests: string[] = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/__zwp/")) apiRequests.push(request.method() + " " + request.url());
    });
    await openPlanner(page);

    await expect(page.locator(".zwp-mode button[title='閲覧モード']")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute("data-zwp-mode", "read");

    // Full tree: every page of the zzmod sample is listed and drawn on the map.
    await expect(page.locator(".zwp-tree__entry")).toHaveCount(25);
    await page.getByRole("button", { name: "マップをすべて展開" }).click();
    await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(25);
    await expect(treeEntry(page, "products")).toHaveAttribute("aria-current", "page");
    await expect(mapNode(page, "products").locator(".zwp-node__card")).toHaveAttribute("aria-pressed", "true");

    // Details of 商品一覧.
    await expect(detailsTitle(page)).toHaveText("商品一覧");
    await expect(details(page).locator(".zwp-details__path")).toHaveText("/products/");
    const props = details(page).locator(".zwp-prop");
    await expect(props).toHaveCount(3);
    await expect(props.nth(0)).toContainText("ページ種別");
    await expect(props.nth(0)).toContainText("一覧ページ");
    await expect(details(page).locator(".zwp-prop__url")).toHaveAttribute("href", "https://takazudomodular.com/products/");
    await expect(details(page).locator(".zwp-note__view")).not.toBeEmpty();
    await expect(details(page).locator(".zwp-details__child")).toHaveCount(3);

    // No edit affordances anywhere in read mode.
    await expect(page.locator(".zwp-prop__edit")).toHaveCount(0);
    await expect(page.locator(".zwp-prop__plain")).toHaveCount(0);
    await expect(page.locator(".zwp-props__add")).toBeHidden();
    await expect(page.getByRole("button", { name: "プロパティ設定" })).toHaveCount(0);
    await expect(page.locator(".zwp-note__quiet")).toHaveCount(0);
    await expect(page.locator(".zwp-details__icon-button")).toHaveCount(0);
    await expect(page.locator(".zwp-save-state")).toBeHidden();

    // JSON view is read-only and offers no import/apply.
    await page.getByRole("button", { name: "データ" }).click();
    const data = page.locator("dialog.zwp-data");
    await expect(data).toBeVisible();
    await expect(data.locator(".zwp-data__source")).toHaveJSProperty("readOnly", true);
    await expect(data.locator(".zwp-data__source")).toHaveValue(/"name": "Takazudo Modular"/);
    await expect(data.getByRole("button", { name: "マップに反映" })).toBeHidden();
    await expect(data.getByRole("button", { name: "読み込み" })).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(data).toBeHidden();

    // Boot data is static: published environment, both projects baked in, no session token.
    const boot = JSON.parse((await page.locator("#zwp-boot").textContent()) ?? "{}");
    expect(boot.environment).toBe("published");
    expect(boot.projects.map((p: { file: string }) => p.file)).toEqual([
      "planner/sitemap.json",
      "planner/guides.json",
      "planner/field-notes.json",
    ]);
    expect(Object.keys(boot).sort()).toEqual(["config", "environment", "icons", "projects", "uiIcons"]);
    expect(boot).not.toHaveProperty("session");
    expect(boot.config).not.toHaveProperty("session");

    expect(apiRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
