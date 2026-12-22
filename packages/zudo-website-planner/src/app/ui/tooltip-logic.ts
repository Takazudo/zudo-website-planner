/** Delays, in milliseconds. */
export const TIP_DELAY = 400;
/** Tips that name a page: they would flicker while the pointer crosses rows or cards. */
export const TIP_DELAY_SLOW = 700;
/** After a tip closes, the next one opens at once for this long. */
export const TIP_WARM = 300;
/** Time for the pointer to cross the gap between a control and its tip. */
export const TIP_GRACE = 120;

const GAP = 6;
const MARGIN = 8;

export function openDelay(input: { slow: boolean; keyboard: boolean; sinceClosed: number }): number {
  if (input.slow) return TIP_DELAY_SLOW;
  return input.keyboard || input.sinceClosed < TIP_WARM ? 0 : TIP_DELAY;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Below the control and centered; above when only that side has room. Always inside the window. */
export function placeTip(
  control: Rect,
  tip: { width: number; height: number },
  view: { width: number; height: number },
): { left: number; top: number } {
  // A map card can reach past the window, so the tip belongs to its visible part.
  const left = Math.max(0, control.left);
  const right = Math.min(view.width, control.right);
  const below = Math.min(view.height, control.bottom) + GAP;
  const above = Math.max(0, control.top) - GAP - tip.height;
  const top = below + tip.height > view.height - MARGIN && above >= MARGIN ? above : below;
  const inside = (value: number, size: number, limit: number) => Math.max(MARGIN, Math.min(value, limit - MARGIN - size));
  return {
    left: Math.floor(inside((left + right) / 2 - tip.width / 2, tip.width, view.width)),
    top: Math.floor(inside(top, tip.height, view.height)),
  };
}
