import { test as base, expect, type Page } from "@playwright/test";
import { restorePlannerFiles } from "./planner-files.js";

export const SELECTION_KEY = "zudo-website-planner:selection";
export const SITEMAP = "planner/sitemap.json";
export const GUIDES = "planner/guides.json";

interface Fixtures {
  /** Page selection seeded on the first load of each test; null leaves storage empty. */
  initialSelection: string | null;
  /** Uncaught page errors, asserted empty after each test. */
  pageErrors: string[];
}

export const test = base.extend<Fixtures>({
  initialSelection: ["products", { option: true }],
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await use(errors);
      expect(errors, "uncaught page errors").toEqual([]);
    },
    { auto: true },
  ],
  page: async ({ page, initialSelection }, use, testInfo) => {
    // A restored file can trigger a dev-server reload; let it land before the test opens the page.
    if (testInfo.project.name === "local" && restorePlannerFiles()) await new Promise((resolve) => setTimeout(resolve, 2000));
    // Seed storage only once per tab so reload-persistence tests see their own writes.
    await page.addInitScript(
      ([key, id]) => {
        if (sessionStorage.getItem("zwp-e2e-seeded")) return;
        sessionStorage.setItem("zwp-e2e-seeded", "1");
        localStorage.clear();
        if (id) localStorage.setItem(key, JSON.stringify({ file: "planner/sitemap.json", id }));
      },
      [SELECTION_KEY, initialSelection] as const,
    );
    await use(page);
    if (testInfo.project.name === "local") restorePlannerFiles();
  },
});

export { expect };

/** Opens the app and waits until the planner shell (not the loading state) is rendered. */
export async function openPlanner(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await expect(page.locator(".zwp-header")).toBeVisible();
  await expect(page.locator(".zwp-map [data-node-id]").first()).toBeVisible();
}

export const details = (page: Page) => page.locator(".zwp-details");
export const detailsTitle = (page: Page) => page.locator(".zwp-details__title h1");
export const mapWorld = (page: Page) => page.locator(".zwp-map__world");
export const mapNode = (page: Page, id: string) => page.locator(`.zwp-map [data-node-id="${id}"]`);
export const treeEntry = (page: Page, id: string) => page.locator(`.zwp-tree__entry[data-tree-entry="${id}"]`);
export const saveState = (page: Page) => page.locator(".zwp-save-state");

export async function setMode(page: Page, mode: "read" | "edit"): Promise<void> {
  const button = page.getByRole("button", { name: mode === "read" ? "閲覧" : "編集", exact: true }).and(page.locator(".zwp-mode button"));
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

export async function camera(page: Page): Promise<string> {
  return (await mapWorld(page).getAttribute("data-zwp-camera")) ?? "";
}

/** Bounding boxes of every rendered map node card, for overlap checks. */
export async function nodeBoxes(page: Page): Promise<{ id: string; x: number; y: number; w: number; h: number }[]> {
  return page.$$eval(".zwp-map [data-node-id]", (nodes) =>
    nodes.map((node) => {
      const card = node.querySelector(".zwp-node__card") ?? node;
      const r = card.getBoundingClientRect();
      return { id: (node as HTMLElement).dataset.nodeId!, x: r.x, y: r.y, w: r.width, h: r.height };
    }),
  );
}
