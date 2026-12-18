/**
 * Geometry for the floating details window, in viewport coordinates.
 * Ported from the accepted R07 prototype (float-geometry.js).
 */

export type FloatSide = "left" | "right" | "top" | "bottom";

export interface FloatBounds {
  x: number;
  y: number;
  /** Edge the window extends past the most, or null when fully inside. */
  side: FloatSide | null;
  /** Size of the square that always stays reachable on screen. */
  tab: number;
  /** Offset of that square relative to the window's top-left corner. */
  tx: number;
  ty: number;
}

/** Visible size (px) at or below which a window counts as parked off screen. */
export const RECALL_THRESHOLD = 32;

const bound = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Clamps a window so that at least a RECALL_THRESHOLD square stays inside the viewport. */
export function floatingBounds(x: number, y: number, w: number, h: number, vw: number, vh: number): FloatBounds {
  const tab = Math.min(RECALL_THRESHOLD, w, h, vw, vh);
  x = bound(x, tab - w, vw - tab);
  y = bound(y, tab - h, vh - tab);
  const left = Math.max(0, x);
  const right = Math.min(vw, x + w);
  const top = Math.max(0, y);
  const bottom = Math.min(vh, y + h);
  const cuts: [FloatSide, number][] = [
    ["left", -x / w],
    ["right", (x + w - vw) / w],
    ["top", -y / h],
    ["bottom", (y + h - vh) / h],
  ];
  const [edge, amount] = cuts.sort((a, b) => b[1] - a[1])[0];
  const side = amount > 0 ? edge : null;
  const cx = side === "left" ? right - tab / 2 : side === "right" ? left + tab / 2 : (left + right) / 2;
  const cy = side === "top" ? bottom - tab / 2 : side === "bottom" ? top + tab / 2 : (top + bottom) / 2;
  return { x, y, side, tab, tx: cx - x - tab / 2, ty: cy - y - tab / 2 };
}

/**
 * Edge at which a window is parked (RECALL_THRESHOLD or less visible on that
 * axis), or null. A slightly clipped window still shows its own title bar, so
 * it never gets a second handle. At corners the dominant clipped axis wins.
 */
export function parkedSide(b: FloatBounds, w: number, h: number, vw: number, vh: number): FloatSide | null {
  const edges: [FloatSide, number][] = [
    ["left", b.x + w],
    ["right", vw - b.x],
    ["top", b.y + h],
    ["bottom", vh - b.y],
  ];
  const parked = edges.filter(([, size]) => size <= b.tab + 0.001);
  return parked.find(([side]) => side === b.side)?.[0] ?? parked[0]?.[0] ?? null;
}

/** Position of the recall control (bw×bh) along the parked edge, kept wholly inside the viewport. */
export function recallPosition(
  b: FloatBounds,
  side: FloatSide,
  w: number,
  h: number,
  vw: number,
  vh: number,
  bw: number,
  bh: number,
  gap: number,
): { x: number; y: number } {
  const midX = (Math.max(0, b.x) + Math.min(vw, b.x + w)) / 2;
  const midY = (Math.max(0, b.y) + Math.min(vh, b.y + h)) / 2;
  const x = side === "left" ? gap : side === "right" ? vw - bw - gap : Math.max(8, Math.min(midX - bw / 2, vw - bw - 8));
  const y = side === "top" ? gap : side === "bottom" ? vh - bh - gap : Math.max(8, Math.min(midY - bh / 2, vh - bh - 8));
  return { x: Math.round(x), y: Math.round(y) };
}

/** Brings a parked or clipped window fully into view below `top`; the lower bound wins for oversized windows. */
export function restoredPosition(
  x: number,
  y: number,
  w: number,
  h: number,
  vw: number,
  vh: number,
  top = 0,
  margin = 8,
): { x: number; y: number } {
  return {
    x: clamp(x, margin, vw - w - margin),
    y: clamp(y, top + margin, vh - h - margin),
  };
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
