import type { Page } from "@playwright/test";
import { SITEMAP_FILE, readJson, writeJson } from "../support/planner-files.js";
import { details, expect, httpError, openPlanner, saveState, setMode, test } from "../support/fixtures.js";
import { editSelectProperty, findNode, openNoteEditor, type ProjectJson } from "../support/editing.js";

const diskPageType = () => findNode(readJson<ProjectJson>(SITEMAP_FILE), "products").props?.find((p) => p.key === "pageType")?.value;

const projectApi = (baseURL: string) => new URL("/__zwp/api/project?file=planner%2Fsitemap.json", baseURL);

/** Records every text the save indicator shows, so short-lived states are not missed. */
async function recordSaveStates(page: Page) {
  await page.evaluate(() => {
    const el = document.querySelector(".zwp-save-state")!;
    const seen: string[] = [];
    (window as unknown as { __saveStates: string[] }).__saveStates = seen;
    new MutationObserver(() => seen.push(el.textContent ?? "")).observe(el, { childList: true, characterData: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { __saveStates: string[] }).__saveStates);
}

// State 12: local edits are written to disk; failures and conflicts are surfaced, never silent.
test.describe("local saving", () => {
  test("a property edit saves to the file on disk", async ({ page }) => {
    await openPlanner(page);
    expect(diskPageType()).toBe("一覧ページ");
    const states = await recordSaveStates(page);

    await editSelectProperty(page, "ページ種別", "ガイド記事");
    await expect(saveState(page)).toHaveText("ローカル保存済み");
    expect(await states()).toContain("保存中…");
    await expect.poll(diskPageType).toBe("ガイド記事");

    // The saved value survives a reload from disk.
    await page.reload();
    await expect(details(page).locator(".zwp-prop").first()).toContainText("ガイド記事");
  });

  test("a failed save is reported and the edit stays recoverable", async ({ page, baseURL, expectConsoleError }) => {
    expectConsoleError(httpError(500, "Internal Server Error", projectApi(baseURL!)));
    await openPlanner(page);
    await page.route("**/__zwp/api/project**", (route) =>
      route.request().method() === "PATCH"
        ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "テスト用の保存失敗" }) })
        : route.fallback(),
    );
    await editSelectProperty(page, "ページ種別", "ガイド記事");
    const state = saveState(page);
    await expect(state).toHaveText("保存できません");
    await expect(state).toHaveClass(/zwp-save-state--error/);
    expect(diskPageType()).toBe("一覧ページ");
    await expect(details(page).locator(".zwp-prop").first()).toContainText("ガイド記事");

    await state.click();
    const review = page.locator("dialog.zwp-review");
    await expect(review.locator(".zwp-review__help")).toContainText("テスト用の保存失敗");
    await expect(review.locator(".zwp-review__help")).toContainText("入力はこのタブに残っています");
    await expect(review.locator(".zwp-review__item").filter({ hasText: "商品一覧" })).toBeVisible();

    // Unsaved work warns before leaving.
    const prompts: string[] = [];
    page.once("dialog", (dialog) => {
      prompts.push(dialog.type());
      void dialog.dismiss();
    });
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => prompts).toEqual(["beforeunload"]);

    await page.unroute("**/__zwp/api/project**");
    await review.getByRole("button", { name: "保存を再試行" }).click();
    await expect(state).toHaveText("ローカル保存済み");
    await expect.poll(diskPageType).toBe("ガイド記事");
  });

  test("a stale revision shows a conflict instead of overwriting the file", async ({ page, baseURL, expectConsoleError }) => {
    expectConsoleError(httpError(412, "Precondition Failed", projectApi(baseURL!)));
    await openPlanner(page);
    const disk = readJson<ProjectJson>(SITEMAP_FILE);
    disk.name = "Takazudo Modular (disk edit)";
    writeJson(SITEMAP_FILE, disk);

    await editSelectProperty(page, "ページ種別", "ガイド記事");
    const state = saveState(page);
    await expect(state).toHaveText("保存できません");
    const after = readJson<ProjectJson>(SITEMAP_FILE);
    expect(after.name).toBe("Takazudo Modular (disk edit)");
    expect(findNode(after, "products").props?.find((p) => p.key === "pageType")?.value).toBe("一覧ページ");
    await expect(details(page).locator(".zwp-prop").first()).toContainText("ガイド記事");

    await state.click();
    const review = page.locator("dialog.zwp-review");
    await expect(review.locator(".zwp-review__help")).toContainText("ファイルが更新されました");
    await expect(review.getByRole("button", { name: "JSON を保存" })).toBeVisible();
    page.once("dialog", (confirm) => void confirm.accept());
    await review.getByRole("button", { name: "ディスクから再読み込み" }).click();
    await expect(state).toHaveText("ローカル保存済み");
    await expect(page).toHaveTitle("Takazudo Modular (disk edit) · zudo-website-planner");
    await expect(details(page).locator(".zwp-prop").first()).toContainText("一覧ページ");
  });

  test("switching to read mode before autosave still writes the typed note", async ({ page }) => {
    await openPlanner(page);
    await openNoteEditor(page);
    await page.keyboard.press("Control+End");
    await page.keyboard.type(" 閲覧へ切替");
    await setMode(page, "read");
    await expect.poll(() => findNode(readJson<ProjectJson>(SITEMAP_FILE), "products").body ?? "").toContain("閲覧へ切替");
    await expect(saveState(page)).toHaveText("ローカル保存済み");
  });
});
