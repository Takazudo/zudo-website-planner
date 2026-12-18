import { describe, expect, it } from "vitest";
import {
  floatingBounds,
  parkedSide,
  recallPosition,
  restoredPosition,
  RECALL_THRESHOLD,
  type FloatSide,
} from "../src/app/details/float-geometry.js";

describe("floatingBounds (R07 float-geometry.test.cjs)", () => {
  it("keeps a reachable square on screen and leaves in-range positions untouched", () => {
    let count = 0;
    for (const [vw, vh, w, h] of [
      [1363, 936, 474, 592],
      [990, 500, 300, 305],
      [1920, 1080, 900, 800],
    ]) {
      for (const x of [-5000, -w, -w + 32, -90, 0, 99, vw - w, vw - w + 60, vw - 32, vw + 500]) {
        for (const y of [-3000, -h, -h + 32, -55, 0, 50, vh - h, vh - h + 25, vh - 32, vh]) {
          const b = floatingBounds(x, y, w, h, vw, vh);
          expect(!!b.side).toBe(x < 0 || y < 0 || x + w > vw || y + h > vh);
          expect(b.x + b.tx).toBeGreaterThanOrEqual(0);
          expect(b.x + b.tx + b.tab).toBeLessThanOrEqual(vw);
          expect(b.y + b.ty).toBeGreaterThanOrEqual(0);
          expect(b.y + b.ty + b.tab).toBeLessThanOrEqual(vh);
          if (x >= 32 - w && x <= vw - 32) expect(b.x).toBe(x);
          if (y >= 32 - h && y <= vh - 32) expect(b.y).toBe(y);
          count++;
        }
      }
    }
    expect(count).toBe(300);
  });

  it("clamps the window so exactly RECALL_THRESHOLD stays visible at each edge", () => {
    const [vw, vh, w, h] = [1440, 900, 392, 655];
    expect(floatingBounds(-9999, 100, w, h, vw, vh).x).toBe(RECALL_THRESHOLD - w);
    expect(floatingBounds(9999, 100, w, h, vw, vh).x).toBe(vw - RECALL_THRESHOLD);
    expect(floatingBounds(100, -9999, w, h, vw, vh).y).toBe(RECALL_THRESHOLD - h);
    expect(floatingBounds(100, 9999, w, h, vw, vh).y).toBe(vh - RECALL_THRESHOLD);
  });

  it("uses a smaller reachable square for a tiny viewport", () => {
    const b = floatingBounds(-500, -500, 300, 300, 20, 25);
    expect(b.tab).toBe(20);
    expect(b.x + b.tx).toBeGreaterThanOrEqual(0);
    expect(b.y + b.ty + b.tab).toBeLessThanOrEqual(25);
  });
});

describe("parkedSide and recallPosition (R07 partial return test)", () => {
  it("reports a parked side only when 32px or less remain on an axis, and keeps every recall size on screen", () => {
    for (const [vw, vh, w, h] of [
      [1363, 936, 474, 592],
      [1934, 1330, 1654, 820],
      [980, 540, 300, 280],
    ]) {
      for (const x of [-w, -w + 33, -50, 0, 60, vw - w, vw - 33, vw])
        for (const y of [-h, -h + 33, -24, 0, 150, vh - h, vh - 33, vh]) {
          const b = floatingBounds(x, y, w, h, vw, vh);
          const s = parkedSide(b, w, h, vw, vh);
          const outside = x + w <= 32 || y + h <= 32 || vw - x <= 32 || vh - y <= 32;
          expect(!!s).toBe(outside);
          if (!s) continue;
          for (const [bw, bh, gap] of [
            [46, 46, 12],
            [42, 115, 0],
            [120, 42, 0],
            [56, 42, 12],
            [146, 40, 12],
            [138, 40, 12],
          ]) {
            const p = recallPosition(b, s, w, h, vw, vh, bw, bh, gap);
            expect(p.x >= 0 && p.y >= 0 && p.x + bw <= vw && p.y + bh <= vh).toBe(true);
          }
        }
    }
  });

  const [vw, vh, w, h] = [1440, 900, 392, 655];
  const edges: [string, number, number, FloatSide][] = [
    ["left", -9999, 120, "left"],
    ["right", 9999, 120, "right"],
    ["top", 500, -9999, "top"],
    ["bottom", 500, 9999, "bottom"],
  ];
  it.each(edges)("parks at the %s edge and places the balloon against it", (_, x, y, side) => {
    const b = floatingBounds(x, y, w, h, vw, vh);
    expect(parkedSide(b, w, h, vw, vh)).toBe(side);
    const p = recallPosition(b, side, w, h, vw, vh, 46, 46, 12);
    if (side === "left") expect(p.x).toBe(12);
    if (side === "right") expect(p.x).toBe(vw - 46 - 12);
    if (side === "top") expect(p.y).toBe(12);
    if (side === "bottom") expect(p.y).toBe(vh - 46 - 12);
  });

  const corners: [string, number, number][] = [
    ["top-left", -9999, -9999],
    ["top-right", 9999, -9999],
    ["bottom-left", -9999, 9999],
    ["bottom-right", 9999, 9999],
  ];
  it.each(corners)("parks in the %s corner with a balloon fully inside the viewport", (_, x, y) => {
    const b = floatingBounds(x, y, w, h, vw, vh);
    const side = parkedSide(b, w, h, vw, vh);
    expect(side).not.toBeNull();
    const p = recallPosition(b, side!, w, h, vw, vh, 46, 46, 12);
    expect(p.x).toBeGreaterThanOrEqual(8);
    expect(p.y).toBeGreaterThanOrEqual(8);
    expect(p.x + 46).toBeLessThanOrEqual(vw - 8);
    expect(p.y + 46).toBeLessThanOrEqual(vh - 8);
  });

  it("never parks a window that is only slightly clipped (its own header is still visible)", () => {
    for (const [x, y] of [
      [-w + 33, 100],
      [vw - 33, 100],
      [100, -h + 33],
      [100, vh - 33],
      [-w + 40, -h + 40],
    ]) {
      const b = floatingBounds(x, y, w, h, vw, vh);
      expect(b.side).not.toBeNull();
      expect(parkedSide(b, w, h, vw, vh)).toBeNull();
    }
  });
});

describe("restoredPosition", () => {
  it("brings a parked window fully into view below the header", () => {
    expect(restoredPosition(-360, 80, 392, 655, 1440, 900, 62)).toEqual({ x: 8, y: 80 });
    expect(restoredPosition(1408, 868, 392, 655, 1440, 900, 62)).toEqual({ x: 1040, y: 237 });
    expect(restoredPosition(500, -623, 392, 655, 1440, 900, 62)).toEqual({ x: 500, y: 70 });
  });
  it("prefers the top-left margin when the window is larger than the viewport", () => {
    expect(restoredPosition(-50, -50, 900, 900, 800, 600, 62)).toEqual({ x: 8, y: 70 });
  });
  it("leaves the window out of parking after restoration on every edge and corner", () => {
    const [vw, vh, w, h] = [1150, 800, 392, 655];
    for (const [x, y] of [
      [-9999, 100],
      [9999, 100],
      [100, -9999],
      [100, 9999],
      [-9999, -9999],
      [9999, -9999],
      [-9999, 9999],
      [9999, 9999],
    ]) {
      const parked = floatingBounds(x, y, w, h, vw, vh);
      const pos = restoredPosition(parked.x, parked.y, w, h, vw, vh, 62);
      const b = floatingBounds(pos.x, pos.y, w, h, vw, vh);
      expect(b.side).toBeNull();
      expect(parkedSide(b, w, h, vw, vh)).toBeNull();
    }
  });
});
