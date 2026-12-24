import { test as base, expect, type Page } from "@playwright/test";
import { restorePlannerFiles, waitUntilServed } from "./planner-files.js";

export const SELECTION_KEY = "zudo-website-planner:selection";
export const SITEMAP = "planner/sitemap.json";
export const GUIDES = "planner/guides.json";

interface Fixtures {
  /** Page selection seeded on the first load of each test; null leaves storage empty. */
  initialSelection: string | null;
  /** Uncaught exceptions and console.error messages; any that the test did not announce fails it. */
  pageErrors: string[];
  /** Announces one console.error by its exact text, as `<text> (<url>)`. It must appear. */
  expectConsoleError: (message: string) => void;
}

const announcedErrors = new WeakMap<Page, string[]>();

export const test = base.extend<Fixtures>({
  initialSelection: ["products", { option: true }],
  // Listeners are attached here, before any test code can navigate.
  pageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        const { url } = message.location();
        // Full Chrome (not the headless shell) requests a favicon by itself; the planner page declares none.
        if (message.type() === "error" && !url.endsWith("/favicon.ico")) errors.push(`${message.text()} (${url})`);
      });
      await use(errors);
      const announced = announcedErrors.get(page) ?? [];
      for (const message of announced) expect(errors, "announced console error").toContain(message);
      expect(
        errors.filter((message) => !announced.includes(message)),
        "uncaught page errors and console errors",
      ).toEqual([]);
    },
    { auto: true },
  ],
  expectConsoleError: async ({ page }, use) => {
    const announced: string[] = [];
    announcedErrors.set(page, announced);
    await use((message) => void announced.push(message));
  },
  page: async ({ page, initialSelection }, use, testInfo) => {
    if (testInfo.project.name === "local") {
      restorePlannerFiles();
      await waitUntilServed(testInfo.project.use.baseURL!);
    }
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

/** The console.error text Chromium writes for a failed request, for expectConsoleError. */
export const httpError = (status: number, reason: string, url: URL) =>
  `Failed to load resource: the server responded with a status of ${status} (${reason}) (${url})`;

/** Opens the app and waits until the planner shell (not the loading state) is rendered. */
export async function openPlanner(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await expect(page.locator(".zwp-header")).toBeVisible();
  await expect(mapNodes(page).first()).toBeVisible();
}

export const details = (page: Page) => page.locator(".zwp-details");
export const detailsTitle = (page: Page) => page.locator(".zwp-details__title h1");
export const mapWorld = (page: Page) => page.locator(".zwp-map__world");
export const mapNode = (page: Page, id: string) => page.locator(`.zwp-map [data-node-id="${id}"]`);
export const treeEntry = (page: Page, id: string) => page.locator(`.zwp-tree__entry[data-tree-entry="${id}"]`);
export const mapNodes = (page: Page) => page.locator(".zwp-map [data-node-id]");
export const mapSurface = (page: Page) => page.locator(".zwp-map__surface");
export const treeResults = (page: Page) => page.locator(".zwp-tree__row--result");
export const treeQuery = (page: Page) => page.getByRole("searchbox", { name: "名前・URLで検索", exact: true });
export const projectSelect = (page: Page) => page.getByRole("combobox", { name: "プロジェクト" });
export const displaySettingsButton = (page: Page) => page.getByRole("button", { name: "表示設定" });
export const modeButton = (page: Page, mode: "read" | "edit") =>
  page.getByRole("group", { name: "操作モード" }).getByRole("button", { name: mode === "read" ? "閲覧" : "編集" });
export const layoutButton = (page: Page, layout: "横型" | "縦型") =>
  page.getByRole("toolbar", { name: "マップの表示" }).getByRole("button", { name: layout });
export const saveState = (page: Page) => page.locator(".zwp-save-state");

export async function setMode(page: Page, mode: "read" | "edit"): Promise<void> {
  const button = modeButton(page, mode);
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

/** Pairs of boxes that overlap, for one assertion on the whole list. */
export function overlaps(boxes: Awaited<ReturnType<typeof nodeBoxes>>): string[] {
  const hits: string[] = [];
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      // 0.5px tolerance for subpixel rounding of touching borders.
      if (a.x + a.w - 0.5 > b.x && b.x + b.w - 0.5 > a.x && a.y + a.h - 0.5 > b.y && b.y + b.h - 0.5 > a.y) hits.push(a.id + "×" + b.id);
    }
  return hits;
}
