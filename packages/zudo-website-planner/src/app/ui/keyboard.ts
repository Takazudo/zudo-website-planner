/** True when a key belongs to a text field or editor, so page shortcuts must leave it alone. */
export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"));
