import type { CDPSession, Page } from "@playwright/test";
import { camera, details, detailsTitle, expect, mapNode, openPlanner, test, treeEntry } from "../support/fixtures.js";

// State 16: phone layout uses drawers for the tree and the details.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("tree drawer opens from the header and closes on the shade", async ({ page }) => {
  await openPlanner(page);
  const left = page.locator("#zwp-left");
  const shade = page.locator(".zwp-shade");
  await expect(left).toBeHidden();
  await expect(shade).toBeHidden();

  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await expect(left).toBeVisible();
  await expect(shade).toBeVisible();
  await shade.click({ position: { x: 380, y: 400 } });
  await expect(left).toBeHidden();

  // Choosing a page in the drawer closes it.
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await treeEntry(page, "brands").click();
  await expect(left).toBeHidden();
  await expect(detailsTitle(page)).toHaveText("ブランド一覧");
});

test("details drawer opens over the map and closes on the backdrop", async ({ page }) => {
  await openPlanner(page);
  const panel = details(page);
  await expect(panel).toBeHidden();
  await expect(panel).toHaveAttribute("data-zwp-dock", "drawer");

  await page.getByRole("button", { name: "ページ詳細の表示切替" }).click();
  await expect(panel).toBeVisible();
  await expect(detailsTitle(page)).toHaveText("商品一覧");
  const box = (await panel.boundingBox())!;
  expect(Math.round(box.width)).toBe(Math.round(390 * 0.93));
  expect(Math.round(box.x + box.width)).toBe(390);

  const backdrop = page.locator(".zwp-details-backdrop");
  await expect(backdrop).toBeVisible();
  await backdrop.click({ position: { x: 5, y: 300 } });
  await expect(panel).toBeHidden();
});

async function smallControls(page: Page, selectors: string[]): Promise<string[]> {
  const small: string[] = [];
  for (const selector of selectors) {
    for (const control of await page.locator(selector).all()) {
      const box = await control.boundingBox();
      if (!box || (box.width >= 32 && box.height >= 32)) continue;
      const name = (await control.getAttribute("aria-label")) ?? (await control.getAttribute("title")) ?? (await control.innerText());
      small.push(`${name}: ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
  }
  return small;
}

test("map controls and tree rows have touch-sized hit boxes", async ({ page }) => {
  await openPlanner(page);
  expect(
    await smallControls(page, [
      ".zwp-zoom button:visible",
      ".zwp-map__prefs",
      ".zwp-map__legend",
      ".zwp-map__expand",
      ".zwp-project__select",
    ]),
  ).toEqual([]);
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  const entry = (await treeEntry(page, "products").boundingBox())!;
  expect(entry.height).toBeGreaterThanOrEqual(32);
});

test("header buttons have touch-sized hit boxes", async ({ page }) => {
  await openPlanner(page);
  expect(await smallControls(page, [".zwp-header button:visible", ".zwp-map__layout"])).toEqual([]);
});

// Playwright has no pinch; Chromium turns CDP touch events into real pointer events. A touchEnd that lists
// points releases only those, which lifts one finger of a pinch; an empty touchEnd releases all.
type Finger = [x: number, y: number];

async function touches(cdp: CDPSession, type: "touchStart" | "touchMove" | "touchEnd", fingers: Finger[], ids = fingers.map((_, i) => i)) {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: fingers.map(([x, y], i) => ({ x, y, id: ids[i] })) });
}

async function readCamera(page: Page) {
  const [x, y, scale] = (await camera(page)).split(",").map(Number);
  return { x, y, scale };
}

async function surfaceOrigin(page: Page) {
  const box = (await page.locator(".zwp-map__surface").boundingBox())!;
  return { x: box.x, y: box.y };
}

/** Two fingers around (cx, cy) moving from one spread to another. */
async function pinch(cdp: CDPSession, cx: number, cy: number, from: number, to: number) {
  await touches(cdp, "touchStart", [[cx - from, cy]], [0]);
  await touches(cdp, "touchStart", [
    [cx - from, cy],
    [cx + from, cy],
  ]);
  for (let step = 1; step <= 8; step++) {
    const half = from + ((to - from) * step) / 8;
    await touches(cdp, "touchMove", [
      [cx - half, cy],
      [cx + half, cy],
    ]);
  }
  await touches(cdp, "touchEnd", []);
}

test.describe("pinch zoom on the map", () => {
  const cx = 195;
  const cy = 470;

  test("pinch out zooms in and pinch in zooms out around the fingers", async ({ page }) => {
    await openPlanner(page);
    const cdp = await page.context().newCDPSession(page);
    const origin = await surfaceOrigin(page);
    const world = (c: { x: number; y: number; scale: number }) => ({
      x: (cx - origin.x - c.x) / c.scale,
      y: (cy - origin.y - c.y) / c.scale,
    });

    const start = await readCamera(page);
    await pinch(cdp, cx, cy, 30, 70);
    const zoomed = await readCamera(page);
    expect(zoomed.scale).toBeGreaterThan(start.scale * 1.5);
    expect(zoomed.scale).toBeLessThanOrEqual(2.5);
    // The world point under the fingers stays under them, within a couple of screen pixels.
    expect(Math.abs(world(zoomed).x - world(start).x) * zoomed.scale).toBeLessThan(2);
    expect(Math.abs(world(zoomed).y - world(start).y) * zoomed.scale).toBeLessThan(2);
    await expect(page.locator(".zwp-zoom__scale")).toHaveText(Math.round(zoomed.scale * 100) + "%");

    await pinch(cdp, cx, cy, 90, 30);
    const shrunk = await readCamera(page);
    expect(shrunk.scale).toBeLessThan(zoomed.scale / 2);
    expect(shrunk.scale).toBeGreaterThanOrEqual(Math.min(0.1, start.scale));
    expect(Math.abs(world(shrunk).x - world(start).x) * shrunk.scale).toBeLessThan(2);
    expect(Math.abs(world(shrunk).y - world(start).y) * shrunk.scale).toBeLessThan(2);

    // The page itself neither zoomed nor scrolled.
    expect(await page.evaluate(() => [visualViewport?.scale, scrollX, scrollY])).toEqual([1, 0, 0]);
  });

  test("the first tap after a pinch selects the tapped page", async ({ page }) => {
    await openPlanner(page);
    const cdp = await page.context().newCDPSession(page);
    const card = mapNode(page, "about").locator(".zwp-node__card");
    const box = (await card.boundingBox())!;
    // Start the pinch on the card itself: the pinch must not select it.
    await pinch(cdp, box.x + box.width / 2, box.y + box.height / 2, 20, 30);
    await expect(card).toHaveAttribute("aria-pressed", "false");
    await card.tap();
    await expect(card).toHaveAttribute("aria-pressed", "true");
  });

  test("one finger still pans", async ({ page }) => {
    await openPlanner(page);
    const cdp = await page.context().newCDPSession(page);
    const start = await readCamera(page);
    await touches(cdp, "touchStart", [[cx, cy]]);
    for (let step = 1; step <= 6; step++) await touches(cdp, "touchMove", [[cx + step * 10, cy + step * 5]]);
    await touches(cdp, "touchEnd", []);
    const end = await readCamera(page);
    expect(end.scale).toBe(start.scale);
    expect(end.x - start.x).toBeCloseTo(60, 0);
    expect(end.y - start.y).toBeCloseTo(30, 0);
  });

  test("lifting one finger mid-pinch keeps panning without a jump", async ({ page }) => {
    await openPlanner(page);
    const cdp = await page.context().newCDPSession(page);
    await touches(cdp, "touchStart", [[cx - 40, cy]], [0]);
    await touches(cdp, "touchStart", [
      [cx - 40, cy],
      [cx + 40, cy],
    ]);
    await touches(cdp, "touchMove", [
      [cx - 60, cy],
      [cx + 60, cy],
    ]);
    const pinched = await readCamera(page);
    // Lift finger 1; finger 0 stays where it is.
    await touches(cdp, "touchEnd", [[cx + 60, cy]], [1]);
    expect(await readCamera(page)).toEqual(pinched);
    for (let step = 1; step <= 5; step++) await touches(cdp, "touchMove", [[cx - 60 + step * 8, cy + step * 6]], [0]);
    await touches(cdp, "touchEnd", []);
    const panned = await readCamera(page);
    expect(panned.scale).toBe(pinched.scale);
    expect(panned.x - pinched.x).toBeCloseTo(40, 0);
    expect(panned.y - pinched.y).toBeCloseTo(30, 0);
  });
});
