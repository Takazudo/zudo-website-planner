import type { Page } from "@playwright/test";
import { details, expect, mapSurface, openPlanner, test } from "../support/fixtures.js";

const VIEW = { width: 1440, height: 900 };
const BALLOON_THRESHOLD = 32;

interface PanelState {
  dock: string;
  parked: string;
  rect: { x: number; y: number; w: number; h: number };
  recall: { x: number; y: number; w: number; h: number } | null;
  side: string;
}

const panelState = (page: Page): Promise<PanelState> =>
  page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".zwp-details")!;
    const r = el.getBoundingClientRect();
    const recall = document.querySelector<HTMLElement>("[data-zwp-recall]");
    const rr = recall && !recall.hidden ? recall.getBoundingClientRect() : null;
    return {
      dock: el.dataset.zwpDock ?? "",
      parked: el.dataset.zwpParked ?? "",
      rect: { x: r.x, y: r.y, w: r.width, h: r.height },
      recall: rr && { x: rr.x, y: rr.y, w: rr.width, h: rr.height },
      side: recall?.dataset.side ?? "",
    };
  });

/** Everything about the map that a floating window must never disturb. */
const mapSnapshot = (page: Page) =>
  page.evaluate(() => {
    const stage = document.querySelector(".zwp-stage")!.getBoundingClientRect();
    const surface = document.querySelector(".zwp-map__surface")!.getBoundingClientRect();
    const world = document.querySelector<HTMLElement>(".zwp-map__world")!;
    return {
      stage: [stage.x, stage.y, stage.width, stage.height].join(","),
      surface: [surface.x, surface.y, surface.width, surface.height].join(","),
      transform: world.style.transform,
      camera: world.dataset.zwpCamera,
      zoom: document.querySelector(".zwp-zoom__scale")!.textContent,
    };
  });

/**
 * Resolves once the window or panel change has reached the map: the stage keeps its size over two
 * frames, so its ResizeObserver has run and any refit it wanted would show in the camera.
 */
const stageSettled = (page: Page) =>
  page.evaluate(async () => {
    const stage = document.querySelector(".zwp-stage")!;
    const size = () => stage.clientWidth + "x" + stage.clientHeight;
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let last = "", stable = 0; stable < 2;) {
      await frame();
      stable = size() === last ? stable + 1 : 0;
      last = size();
    }
  });

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, steps = 15) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

async function headPoint(page: Page) {
  const head = (await page.locator(".zwp-details__head").boundingBox())!;
  return { x: head.x + 40, y: head.y + head.height / 2 };
}

const fullyInView = (r: PanelState["rect"]) => r.x >= 0 && r.y >= 0 && r.x + r.w <= VIEW.width && r.y + r.h <= VIEW.height;

/** True when the centre of the control is hit-tested to the control itself (nothing covers it). */
const isHittable = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel)!;
    const r = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }, selector);

test.beforeEach(async ({ page }) => {
  await openPlanner(page);
  await expect(details(page)).toBeVisible();
});

// State 5: right, bottom, float and minimized docks via buttons and Alt+1..Alt+4.
test("details dock modes follow buttons and Alt shortcuts", async ({ page }) => {
  const main = (await page.locator(".zwp-main").boundingBox())!;
  let s = await panelState(page);
  expect(s.dock).toBe("right");
  expect(Math.round(s.rect.x + s.rect.w)).toBe(Math.round(main.x + main.width));

  await page.keyboard.press("Alt+3");
  s = await panelState(page);
  expect(s.dock).toBe("bottom");
  expect(Math.round(s.rect.y + s.rect.h)).toBe(Math.round(main.y + main.height));
  expect(s.rect.w).toBeGreaterThan(main.width / 2);

  await page.keyboard.press("Alt+1");
  s = await panelState(page);
  expect(s.dock).toBe("float");
  expect(await details(page).evaluate((el) => getComputedStyle(el).position)).toBe("fixed");
  expect(fullyInView(s.rect)).toBe(true);

  await page.keyboard.press("Alt+4");
  s = await panelState(page);
  expect(s.dock).toBe("minimized");
  await expect(page.locator(".zwp-details__title-text")).toHaveText("商品一覧");
  await expect(page.locator(".zwp-details__scroll")).toBeHidden();
  await page.keyboard.press("Alt+4");
  expect((await panelState(page)).dock).toBe("float");

  await page.keyboard.press("Alt+2");
  expect((await panelState(page)).dock).toBe("right");

  const docks = page.locator(".zwp-details__dock");
  expect(
    await docks.evaluateAll((buttons) =>
      buttons.map((b) => b.getAttribute("aria-keyshortcuts") + ":" + (b as HTMLElement).dataset.dockMode),
    ),
  ).toEqual(["Alt+1:float", "Alt+2:right", "Alt+3:bottom", "Alt+4:minimized"]);
  for (const mode of ["bottom", "float", "minimized", "right"]) {
    await page.locator(`.zwp-details__dock[data-dock-mode="${mode}"]`).click();
    expect((await panelState(page)).dock).toBe(mode);
    await expect(page.locator(`.zwp-details__dock[data-dock-mode="${mode}"]`)).toHaveAttribute("aria-pressed", "true");
  }
});

// States 6/7/8: parking past each edge and corner shows the balloon; recovery restores the whole window.
test.describe("floating window parking", () => {
  const targets: Record<string, { x: number; y: number }> = {
    left: { x: 1, y: 400 },
    right: { x: VIEW.width - 1, y: 400 },
    top: { x: 700, y: 1 },
    bottom: { x: 700, y: VIEW.height - 1 },
    "top-left": { x: 1, y: 1 },
    "top-right": { x: VIEW.width - 1, y: 1 },
    "bottom-left": { x: 1, y: VIEW.height - 1 },
    "bottom-right": { x: VIEW.width - 1, y: VIEW.height - 1 },
  };

  for (const [name, target] of Object.entries(targets)) {
    test(`parks past the ${name} edge and recovers with a click`, async ({ page }) => {
      await page.keyboard.press("Alt+1");
      const base = await mapSnapshot(page);
      await drag(page, await headPoint(page), target);

      const s = await panelState(page);
      expect(s.parked).toBe("true");
      expect(s.recall, "balloon visible").not.toBeNull();
      const balloon = s.recall!;
      expect(balloon.x >= 0 && balloon.y >= 0 && balloon.x + balloon.w <= VIEW.width && balloon.y + balloon.h <= VIEW.height).toBe(true);
      expect(name.split("-")).toContain(s.side);
      const visible = {
        w: Math.min(VIEW.width, s.rect.x + s.rect.w) - Math.max(0, s.rect.x),
        h: Math.min(VIEW.height, s.rect.y + s.rect.h) - Math.max(0, s.rect.y),
      };
      expect(visible.w <= BALLOON_THRESHOLD || visible.h <= BALLOON_THRESHOLD, JSON.stringify(visible)).toBe(true);

      // Moving the window never touches the map camera or stage; uncovered map controls stay clickable.
      expect(await mapSnapshot(page)).toEqual(base);
      expect(await isHittable(page, ".zwp-zoom__scale")).toBe(true);
      expect(await isHittable(page, ".zwp-map__prefs")).toBe(true);
      expect(await page.evaluate(() => !!document.elementFromPoint(300, 500)?.closest(".zwp-stage"))).toBe(true);

      await page.locator("[data-zwp-recall]").click();
      const after = await panelState(page);
      expect(after.parked).toBe("false");
      expect(after.recall).toBeNull();
      await expect(page.locator("[data-zwp-recall]")).toBeHidden();
      expect(fullyInView(after.rect), JSON.stringify(after.rect)).toBe(true);
      expect(await mapSnapshot(page)).toEqual(base);
    });
  }

  test("a slightly clipped window keeps its header and shows no balloon", async ({ page }) => {
    await page.keyboard.press("Alt+1");
    const s0 = await panelState(page);
    const from = await headPoint(page);
    await drag(page, from, { x: from.x + (VIEW.width - s0.rect.x - s0.rect.w) + 150, y: from.y });
    const s = await panelState(page);
    expect(s.rect.x + s.rect.w).toBeGreaterThan(VIEW.width);
    expect(s.recall).toBeNull();
    expect(s.parked).toBe("false");
  });

  test("dragging the balloon inward recovers the window without a stale balloon", async ({ page }) => {
    await page.keyboard.press("Alt+1");
    const base = await mapSnapshot(page);
    await drag(page, await headPoint(page), { x: 1, y: 400 });
    const balloon = (await panelState(page)).recall!;
    expect(balloon).not.toBeNull();
    const start = { x: balloon.x + balloon.w / 2, y: balloon.y + balloon.h / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    let stale = false;
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(start.x + i * 25, start.y);
      const st = await panelState(page);
      const visibleW = Math.min(VIEW.width, st.rect.x + st.rect.w) - Math.max(0, st.rect.x);
      if (visibleW > BALLOON_THRESHOLD && st.recall) stale = true;
    }
    await page.mouse.up();
    const s = await panelState(page);
    expect(stale, "balloon stayed after the window became visible").toBe(false);
    expect(s.recall).toBeNull();
    expect(s.parked).toBe("false");
    expect(s.rect.x + s.rect.w).toBeGreaterThan(BALLOON_THRESHOLD);
    expect(await mapSnapshot(page)).toEqual(base);
  });

  test("moving, resizing and minimizing the window keep the map camera, zoom and stage", async ({ page }) => {
    await page.keyboard.press("Alt+1");
    await page.getByRole("button", { name: "拡大" }).click();
    const base = await mapSnapshot(page);

    const from = await headPoint(page);
    await drag(page, from, { x: from.x - 400, y: from.y + 120 });
    expect(await mapSnapshot(page)).toEqual(base);

    for (const dir of ["n", "e", "s", "w", "ne", "nw", "sw", "se"]) {
      const before = (await panelState(page)).rect;
      const handle = (await page.locator(`[data-resize="${dir}"]`).boundingBox())!;
      const c = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
      const dx = dir.includes("e") ? 30 : dir.includes("w") ? -30 : 0;
      const dy = dir.includes("s") ? 20 : dir.includes("n") ? -20 : 0;
      await drag(page, c, { x: c.x + dx, y: c.y + dy }, 6);
      const after = (await panelState(page)).rect;
      if (dx) expect(after.w, dir).toBeCloseTo(before.w + Math.abs(dx), 0);
      if (dy) expect(after.h, dir).toBeCloseTo(before.h + Math.abs(dy), 0);
      expect(await mapSnapshot(page), dir).toEqual(base);
    }

    await page.keyboard.press("Alt+4");
    expect((await panelState(page)).dock).toBe("minimized");
    expect(await mapSnapshot(page)).toEqual(base);
    await page.keyboard.press("Alt+4");
    expect(await mapSnapshot(page)).toEqual(base);

    // The uncovered map controls still work after all of that.
    await page.getByRole("button", { name: "縮小" }).click();
    await expect.poll(async () => (await mapSnapshot(page)).camera).not.toBe(base.camera);
  });
});

// Stage resizes refit only while the camera is still auto-fitted; undocking keeps it.
test("stage resizes refit an auto-fitted map and keep a moved one", async ({ page }) => {
  const cam = async () => (await mapSnapshot(page)).camera;
  const initial = await cam();
  await page.keyboard.press("Alt+1");
  await expect(details(page)).toHaveAttribute("data-zwp-dock", "float");
  await stageSettled(page);
  expect(await cam(), "undocking keeps the camera").toBe(initial);
  await page.keyboard.press("Alt+3");
  await expect.poll(cam, { message: "docking at the bottom refits" }).not.toBe(initial);
  await page.keyboard.press("Alt+2");
  await expect.poll(cam, { message: "docking right refits back" }).toBe(initial);

  const surface = (await mapSurface(page).boundingBox())!;
  await drag(page, { x: surface.x + 200, y: surface.y + 300 }, { x: surface.x + 260, y: surface.y + 340 }, 6);
  const panned = await cam();
  expect(panned).not.toBe(initial);
  await page.keyboard.press("Alt+3");
  await expect(details(page)).toHaveAttribute("data-zwp-dock", "bottom");
  await stageSettled(page);
  expect(await cam(), "a panned camera survives docking").toBe(panned);
  await page.getByRole("button", { name: "サイトツリーの表示切替" }).click();
  await expect(page.locator("#zwp-left")).toBeHidden();
  await stageSettled(page);
  expect(await cam(), "and panel toggles").toBe(panned);
});

test("the resize handle reports the panel size after dragging, arrow keys and a dock change", async ({ page }) => {
  await openPlanner(page);
  const handle = page.getByRole("separator", { name: "ページ詳細の大きさを変更" });
  const expectSize = async (side: "width" | "height") => {
    const size = Math.round((await details(page).boundingBox())![side]);
    await expect(handle).toHaveAttribute("aria-valuenow", String(size));
    expect(Number(await handle.getAttribute("aria-valuemin"))).toBeLessThanOrEqual(size);
    expect(Number(await handle.getAttribute("aria-valuemax"))).toBeGreaterThanOrEqual(size);
    return size;
  };
  const initial = await expectSize("width");

  const box = (await handle.boundingBox())!;
  const grab = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await drag(page, grab, { x: grab.x - 80, y: grab.y });
  expect(await expectSize("width")).toBe(initial + 80);
  await handle.press("ArrowRight");
  expect(await expectSize("width")).toBe(initial + 64);

  await page.keyboard.press("Alt+3");
  await expect(handle).toHaveAttribute("aria-orientation", "horizontal");
  const height = await expectSize("height");
  await handle.press("ArrowUp");
  expect(await expectSize("height")).toBe(height + 16);
});
