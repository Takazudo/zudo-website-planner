import type { PlannerStore } from "../state/store.js";
import { treeState } from "../tree/tree-state.js";
import { isTyping } from "../ui/keyboard.js";
import { marksState } from "./marks-state.js";

/**
 * Page-wide keys for selection and marks. They listen on the window, after every
 * document listener, so a menu or drawer that handles Escape first keeps it.
 */
export function bindMarkKeys(store: PlannerStore): () => void {
  const state = marksState(store);
  const tree = treeState(store);
  const onEscape = (): boolean => {
    if (store.selection.value.size > 1) state.clearSelection();
    else if (state.boxTool.value) state.boxTool.value = false;
    else if (state.highlight.value.size) state.clearHighlight();
    else return false;
    return true;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey) return;
    if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
    const key = event.key.toLowerCase();
    let handled = false;
    if (event.ctrlKey || event.metaKey) {
      if (key === "z") handled = event.shiftKey ? state.redo() : state.undo();
    } else if (key === "escape") handled = onEscape();
    else if (!store.canEdit.value || event.repeat) return;
    else if (key === "v") {
      state.boxTool.value = !state.boxTool.value;
      handled = true;
    } else if (/^[1-8]$/.test(key)) {
      // Narrowing keeps the selection. A key press must not mark pages when none of them is in the shown branch.
      if (![...store.selection.value].some((id) => tree.contains(id))) return;
      const mark = state.legend.value[Number(key) - 1];
      if (mark) state.toggleMark(mark.id, store.selection.value);
      handled = Boolean(mark);
    }
    if (handled) event.preventDefault();
  };
  window.addEventListener("keydown", onKey);
  return () => window.removeEventListener("keydown", onKey);
}
