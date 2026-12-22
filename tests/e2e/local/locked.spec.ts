import { spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { REPO_ROOT, SITE_DIR, SITE_ROOT, readJson, writeJson } from "../support/planner-files.js";
import { details, expect, httpError, openPlanner, test } from "../support/fixtures.js";
import { openPalette } from "../support/palette.js";
import { openProjectNote, projectNote } from "../support/project-note.js";

const LOCKED_PORT = 4313;
const LOCKED_URL = `http://127.0.0.1:${LOCKED_PORT}/`;
const FORBIDDEN = { status: 403, message: "このプロジェクトでは編集が許可されていません。" };

/**
 * A throwaway copy of the fixture site at the same depth under a temp root, with the repo's
 * node_modules and packages linked in so workspace imports resolve. Editing its config never
 * touches files the shared local dev server (port 4312) watches.
 */
function createDemoCopy(): { root: string; demo: string; config: string; sitemap: string } {
  const root = mkdtempSync(join(tmpdir(), "zwp-e2e-locked-"));
  const demo = join(root, SITE_DIR);
  mkdirSync(join(demo, ".."), { recursive: true });
  cpSync(SITE_ROOT, demo, { recursive: true, filter: (src) => !/[\\/](dist|public-dist|\.zfb-build|\.wrangler)$/.test(src) });
  symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"), "dir");
  symlinkSync(join(REPO_ROOT, "packages"), join(root, "packages"), "dir");
  return { root, demo, config: join(demo, "planner.config.json"), sitemap: join(demo, "planner/sitemap.json") };
}

/** R07 fixtures/locked.config.json semantics: allowEdit=false even though localMode asks for edit. */
function setAllowEdit(configFile: string, allowEdit: boolean) {
  writeJson(configFile, { ...readJson<Record<string, unknown>>(configFile), allowEdit, localMode: "edit" });
}

async function startServer(cwd: string): Promise<ChildProcess> {
  const child = spawn(join(REPO_ROOT, "node_modules/.bin/zfb"), ["dev", "--host", "127.0.0.1", "--port", String(LOCKED_PORT)], {
    cwd,
    detached: true,
    stdio: "ignore",
  });
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(LOCKED_URL)).ok) return child;
    } catch {
      // not listening yet
    }
    // Poll interval: the server has no other start signal, its output is discarded.
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  await stopServer(child);
  throw new Error("locked dev server did not start");
}

/** Stops the whole process group and waits for it, so nothing writes into the copy afterwards. */
async function stopServer(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const exited = new Promise((resolve) => child.once("exit", resolve));
  try {
    process.kill(-child.pid!, "SIGTERM");
  } catch {
    return;
  }
  // Upper bound, in case the process ignores SIGTERM.
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  // Give the group's children a moment to flush and exit after the leader.
  await new Promise((resolve) => setTimeout(resolve, 500));
}

const sessionOf = (page: Page) =>
  page.evaluate(
    async () => ((await (await fetch("/__zwp/api/session", { cache: "no-store" })).json()) as { session: string | null }).session,
  );

/** PATCHes the products note through the real local API with a current revision and the given session. */
const patchProducts = (page: Page, session: string | null) =>
  page.evaluate(async (token) => {
    const url = "/__zwp/api/project?file=planner/sitemap.json";
    const rev = ((await (await fetch(url, { cache: "no-store" })).json()) as { rev: string }).rev;
    const res = await fetch(url, {
      method: "PATCH",
      headers: { "content-type": "application/json", "if-match": rev, "x-zwp-session": token ?? "" },
      body: JSON.stringify({ pages: [{ id: "products", body: "locked write" }] }),
    });
    return { status: res.status, message: ((await res.json()) as { message: string }).message };
  }, session);

// State 14: a locked configuration has no edit mode and its local API refuses writes.
test("allowEdit=false offers no edit mode and the local API rejects writes", async ({ page, expectConsoleError }) => {
  expectConsoleError(httpError(403, "Forbidden", new URL("/__zwp/api/project?file=planner/sitemap.json", LOCKED_URL)));
  test.setTimeout(150_000);
  const copy = createDemoCopy();
  let server: ChildProcess | undefined;
  try {
    setAllowEdit(copy.config, false);
    server = await startServer(copy.demo);
    await openPlanner(page, LOCKED_URL);

    await expect(page.locator(".zwp-mode")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-zwp-mode", "read");
    await expect(page.locator(".zwp-save-state")).toBeHidden();
    await expect(details(page).locator(".zwp-prop")).toHaveCount(3);
    await expect(page.locator(".zwp-prop__edit")).toHaveCount(0);
    await expect(page.locator(".zwp-props__add")).toBeHidden();
    await expect(page.locator(".zwp-note__quiet")).toHaveCount(0);
    await expect(page.locator(".zwp-details__icon-button")).toHaveCount(0);
    await expect(page.locator(".zwp-map__box-tool")).toBeHidden();
    await page.keyboard.press("v");
    await expect(page.locator(".zwp-map--box")).toHaveCount(0);
    await openPalette(page);
    await expect(page.locator('[data-command="view.tree"]')).toBeVisible();
    await expect(page.locator('[data-command^="edit."], [data-command="open.fields"]')).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.locator(".zwp-map__legend").click();
    await expect(page.locator("dialog.zwp-legend")).toBeVisible();
    await expect(page.locator("dialog.zwp-legend").getByRole("button", { name: "マークを追加" })).toBeHidden();
    await page.keyboard.press("Escape");
    await openProjectNote(page);
    await expect(projectNote(page).locator(".zwp-note__empty")).toHaveText("ノートはまだありません");
    await expect(projectNote(page).locator(".zwp-note__hint")).toHaveCount(0);
    await expect(projectNote(page).locator(".zwp-note__quiet")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "データ" }).click();
    await expect(page.locator(".zwp-data__source")).toHaveJSProperty("readOnly", true);
    await expect(page.getByRole("button", { name: "マップに反映" })).toBeHidden();
    await page.keyboard.press("Escape");

    const before = readJson(copy.sitemap);
    expect(await sessionOf(page)).toBeNull();
    expect(await patchProducts(page, "")).toEqual(FORBIDDEN);

    // The API re-reads the config per request: a session issued while editing was allowed
    // stops working as soon as allowEdit is turned off again.
    setAllowEdit(copy.config, true);
    const session = await sessionOf(page);
    expect(session).toBeTruthy();
    setAllowEdit(copy.config, false);
    expect(await sessionOf(page)).toBeNull();
    expect(await patchProducts(page, session)).toEqual(FORBIDDEN);
    expect(readJson(copy.sitemap)).toEqual(before);
  } finally {
    if (server) await stopServer(server);
    rmSync(copy.root, { recursive: true, force: true });
  }
});
