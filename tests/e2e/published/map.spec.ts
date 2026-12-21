import type { Page } from "@playwright/test";
import { camera, expect, mapNode, mapWorld, nodeBoxes, openPlanner, test } from "../support/fixtures.js";

const scaleOf = async (page: Page) => Number((await camera(page)).split(",")[2]);

async function openDisplaySettings(page: Page) {
  const toggle = page.locator(".zwp-map__prefs");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  const panel = page.getByRole("dialog", { name: "表示設定" });
  await expect(panel).toBeVisible();
  return panel;
}

function overlaps(boxes: { id: string; x: number; y: number; w: number; h: number }[]): string[] {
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

// State 3: the guides project (long titles) never overlaps node boxes in any sizing mode or orientation.
test("guides project has no overlapping node boxes in fixed, max and auto sizing", async ({ page }) => {
  await openPlanner(page);
  await page.locator(".zwp-project__select").selectOption("planner/guides.json");
  await expect(page.locator(".zwp-project__select")).toHaveValue("planner/guides.json");
  await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(10);

  for (const orientation of ["横型レイアウト", "縦型レイアウト"]) {
    await page.getByTitle(orientation).click();
    for (const [label, mode] of [
      ["固定", "fixed"],
      ["上限あり", "max"],
      ["自動", "auto"],
    ]) {
      const panel = await openDisplaySettings(page);
      await panel.getByRole("button", { name: label, exact: true }).click();
      await expect(mapWorld(page)).toHaveClass(new RegExp(`zwp-map__world--width-${mode}`));
      await page.locator(".zwp-map__prefs").click();
      await page.getByRole("button", { name: "全体を表示" }).click();
      const boxes = await nodeBoxes(page);
      expect(boxes).toHaveLength(10);
      expect(boxes.every((box) => box.w > 0 && box.h > 0)).toBe(true);
      expect(overlaps(boxes), `${orientation} / ${mode}`).toEqual([]);
    }
  }
});

// State 4: layout orientation, branch folding, zoom, fit and tree search.
test.describe("map controls", () => {
  test("switches between horizontal and vertical layouts", async ({ page }) => {
    await openPlanner(page);
    const horizontal = page.getByTitle("横型レイアウト");
    const vertical = page.getByTitle("縦型レイアウト");
    await expect(horizontal).toHaveAttribute("aria-pressed", "true");
    await expect(mapWorld(page)).toHaveClass(/zwp-map__world--horizontal/);
    let root = (await mapNode(page, "home").boundingBox())!;
    let child = (await mapNode(page, "about").boundingBox())!;
    expect(child.x).toBeGreaterThan(root.x + root.width - 1);

    await vertical.click();
    await expect(vertical).toHaveAttribute("aria-pressed", "true");
    await expect(horizontal).toHaveAttribute("aria-pressed", "false");
    await expect(mapWorld(page)).toHaveClass(/zwp-map__world--vertical/);
    root = (await mapNode(page, "home").boundingBox())!;
    child = (await mapNode(page, "about").boundingBox())!;
    expect(child.y).toBeGreaterThan(root.y + root.height - 1);
  });

  test("folds and unfolds a branch on the map", async ({ page }) => {
    await openPlanner(page);
    await page.getByRole("button", { name: "マップをすべて展開" }).click();
    await expect(mapNode(page, "brand-oxi")).toHaveCount(1);
    const toggle = mapNode(page, "brands").locator(".zwp-node__toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(mapNode(page, "brand-oxi")).toHaveCount(0);
    // Folding on the map leaves the tree untouched.
    await expect(page.locator('.zwp-tree__row[data-tree-id="brand-oxi"]')).toHaveCount(1);
    await toggle.click();
    await expect(mapNode(page, "brand-oxi")).toHaveCount(1);

    await page.getByRole("button", { name: "マップを折りたたむ" }).click();
    // Collapsing keeps the root and its direct children (7) visible.
    await expect(page.locator(".zwp-map [data-node-id]")).toHaveCount(8);
    await expect(mapNode(page, "products").locator(".zwp-node__toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("button", { name: "マップをすべて展開" })).toBeVisible();
  });

  test("zooms in, out, back to 100% and fits the whole map", async ({ page }) => {
    await openPlanner(page);
    const scaleText = page.locator(".zwp-zoom__scale");
    const start = await scaleOf(page);
    await page.getByRole("button", { name: "拡大" }).click();
    await expect.poll(() => scaleOf(page)).toBeCloseTo(start * 1.2, 3);
    await page.getByRole("button", { name: "縮小" }).click();
    await page.getByRole("button", { name: "縮小" }).click();
    await expect.poll(() => scaleOf(page)).toBeCloseTo(start / 1.2, 3);
    await scaleText.click();
    await expect.poll(() => scaleOf(page)).toBe(1);
    await expect(scaleText).toHaveText("100%");

    await page.getByRole("button", { name: "マップをすべて展開" }).click();
    for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "拡大" }).click();
    await page.getByRole("button", { name: "全体を表示" }).click();
    const surface = (await page.locator(".zwp-map__surface").boundingBox())!;
    const boxes = await nodeBoxes(page);
    expect(boxes).toHaveLength(25);
    for (const box of boxes) {
      expect(box.x, box.id).toBeGreaterThanOrEqual(surface.x - 0.5);
      expect(box.y, box.id).toBeGreaterThanOrEqual(surface.y - 0.5);
      expect(box.x + box.w, box.id).toBeLessThanOrEqual(surface.x + surface.width + 0.5);
      expect(box.y + box.h, box.id).toBeLessThanOrEqual(surface.y + surface.height + 0.5);
    }
  });

  test("tree search highlights matches, selects with Enter and reports empty results", async ({ page }) => {
    await openPlanner(page);
    const query = page.getByRole("searchbox", { name: "名前・URLで検索" }).or(page.locator(".zwp-tree__query"));
    await query.fill("ガイド");
    const results = page.locator(".zwp-tree__row--result");
    await expect(results.first()).toBeVisible();
    const ids = await results.evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.treeId));
    expect(ids).toContain("guides");
    await expect(page.locator(".zwp-tree__mark").first()).toHaveText("ガイド");
    await query.press("Enter");
    await expect(mapNode(page, ids[0]!).locator(".zwp-node__card")).toHaveAttribute("aria-pressed", "true");

    await query.fill("該当なしのページ名zzz");
    await expect(page.locator(".zwp-tree__empty")).toHaveText("一致するページがありません");
    await expect(results).toHaveCount(0);
    await query.press("Escape");
    await expect(query).toHaveValue("");
    await expect(page.locator(".zwp-tree__entry").first()).toBeVisible();
  });
});

test("a Safari trackpad pinch (GestureEvent) zooms around the pointer", async ({ page }) => {
  await openPlanner(page);
  const before = await scaleOf(page);
  // Chromium has no GestureEvent; replay the events Safari sends with their scale and position.
  await page.evaluate(() => {
    const surface = document.querySelector(".zwp-map__surface")!;
    const fire = (type: string, scale: number) => {
      const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: 700, clientY: 450 });
      surface.dispatchEvent(event);
      return event.defaultPrevented;
    };
    if (!fire("gesturestart", 1) || !fire("gesturechange", 1.25) || !fire("gesturechange", 1.5)) throw new Error("not prevented");
    fire("gestureend", 1.5);
  });
  expect(await scaleOf(page)).toBeCloseTo(Math.min(2.5, before * 1.5), 3);
});
