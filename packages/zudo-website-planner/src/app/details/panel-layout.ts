import type { DockMode } from "../state/store.js";

/** Persisted details-panel preferences. Stored apart from project content. */
export interface PanelLayout {
  mode: DockMode;
  /** Mode restored when leaving the minimized state. */
  last: Exclude<DockMode, "minimized">;
  /** Floating window rectangle. x null means "18px from the right edge". y is in viewport pixels. */
  float: { x: number | null; y: number; w: number; h: number };
  /** User-chosen right dock width, or null for the responsive default. */
  right: number | null;
  /** Bottom dock height. */
  bottom: number;
}

export const PANEL_STORAGE_KEY = "panel:v1";
export const DOCK_MODES: readonly DockMode[] = ["float", "right", "bottom", "minimized"];
/** Alt+1..Alt+4 in R07 order: float, right, bottom, minimized. */
export const DOCK_SHORTCUTS: readonly DockMode[] = DOCK_MODES;
export const DOCK_LABELS: Record<DockMode, string> = {
  float: "フロート表示",
  right: "右に固定",
  bottom: "下に固定",
  minimized: "最小化",
};

export const FLOAT_MIN_W = 300;
export const FLOAT_MIN_H = 235;
export const FLOAT_DEFAULT_OFFSET = 18;
export const RIGHT_MIN = 300;
export const BOTTOM_MIN = 180;

export const DEFAULT_LAYOUT: PanelLayout = {
  mode: "right",
  last: "right",
  float: { x: null, y: 62 + FLOAT_DEFAULT_OFFSET, w: 392, h: 655 },
  right: null,
  bottom: 350,
};

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const sane = (v: unknown, lo: number, hi: number): v is number => finite(v) && v >= lo && v <= hi;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Accepts stored data field by field; anything malformed falls back to the default for that field. */
export function normalizeLayout(input: unknown): PanelLayout {
  const out = structuredClone(DEFAULT_LAYOUT);
  if (!isRecord(input)) return out;
  if (typeof input.mode === "string" && (DOCK_MODES as readonly string[]).includes(input.mode)) out.mode = input.mode as DockMode;
  if (input.last === "float" || input.last === "right" || input.last === "bottom") out.last = input.last;
  if (isRecord(input.float)) {
    const f = input.float;
    if (f.x === null || sane(f.x, -100_000, 100_000)) out.float.x = f.x as number | null;
    if (sane(f.y, -100_000, 100_000)) out.float.y = f.y;
    if (sane(f.w, FLOAT_MIN_W, 100_000)) out.float.w = f.w;
    if (sane(f.h, 100, 100_000)) out.float.h = f.h;
  }
  if (input.right === null || sane(input.right, RIGHT_MIN, 100_000)) out.right = input.right as number | null;
  if (sane(input.bottom, BOTTOM_MIN, 100_000)) out.bottom = input.bottom;
  return out;
}

export type DockAction = { kind: "restore" } | { kind: "set"; layout: PanelLayout };

/**
 * Mode change rules from R07: choosing float while floating brings the window
 * back into view; choosing minimized while minimized returns to the last mode.
 */
export function nextDock(layout: PanelLayout, requested: DockMode, open: boolean): DockAction {
  if (requested === "float" && layout.mode === "float" && open) return { kind: "restore" };
  let mode = requested;
  if (mode === "minimized" && layout.mode === "minimized") mode = layout.last;
  return { kind: "set", layout: { ...layout, mode, last: mode === "minimized" ? layout.last : mode } };
}
