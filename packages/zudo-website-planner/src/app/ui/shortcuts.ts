/** Keyboard shortcuts as shown to people, in one place for tooltips and lists of commands. */
const isApple = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform);

/** A key pressed together with ⌘ on Apple systems and with Ctrl elsewhere. */
const withMod = (key: string) => (isApple() ? "⌘" : "Ctrl+") + key;

export const SHORTCUTS = {
  boxSelect: "V",
  clear: "Esc",
  close: "Esc",
  finishNote: withMod("Enter"),
  fitMap: "0",
  zoomIn: "+",
  zoomOut: "-",
} as const;
