/** Keyboard shortcuts as shown to people, in one place for tooltips and the command palette. */
const isApple = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/** A key pressed together with ⌘ on Apple systems and with Ctrl elsewhere. */
const withMod = (key: string, shift = false) => (isApple() ? (shift ? "⇧" : "") + "⌘" : shift ? "Ctrl+Shift+" : "Ctrl+") + key;

export const SHORTCUTS = {
  boxSelect: "V",
  clear: "Esc",
  close: "Esc",
  finishNote: withMod("Enter"),
  fitMap: "0",
  marks: "1–8",
  palette: withMod("K"),
  redo: withMod("Z", true),
  searchTree: "/",
  undo: withMod("Z"),
  zoomIn: "+",
  zoomOut: "-",
} as const;

/** The palette's shortcut in the syntax of aria-keyshortcuts. */
export const PALETTE_ARIA_KEYS = isApple() ? "Meta+K" : "Control+K";

/**
 * True for ⌘K on Apple systems and Ctrl+K elsewhere. On a Mac, Ctrl+K deletes to the end of the line in
 * every text field, so it stays with the field.
 */
export function isPaletteKey(
  event: Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">,
  apple = isApple(),
): boolean {
  if (event.key.toLowerCase() !== "k" || event.altKey || event.shiftKey) return false;
  return apple ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
}
