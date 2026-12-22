import { computed, getScope } from "@takazudo/zfb/zudo-react";
import type { PlannerStore } from "../state/store.js";
import { marksState } from "./marks-state.js";

const TOAST_MS = 6000;

/** Says what a mark change did and offers to undo it. The status region stays mounted so it is announced. */
export function MarkToast(props: { store: PlannerStore }) {
  const { store } = props;
  const state = marksState(store);
  const scope = getScope();
  let timer: ReturnType<typeof setTimeout> | undefined;
  scope.effect(() => {
    const shown = state.toast.value;
    clearTimeout(timer);
    if (shown) timer = setTimeout(() => (state.toast.value = null), TOAST_MS);
  });
  // A message about one project says nothing about the next one, and undo works on the active project.
  scope.effect(() => {
    void store.activeFile.value;
    void store.rebases.value;
    void store.canEdit.value;
    state.toast.value = null;
  });
  scope.onCleanup(() => clearTimeout(timer));
  return (
    <div class="zwp-toast-area">
      <div class="zwp-toast" hidden={computed(() => !state.toast.value)}>
        <span role="status">{computed(() => state.toast.value?.text ?? "")}</span>
        <button
          type="button"
          hidden={computed(() => !state.toast.value?.undo)}
          on:click={() => {
            state.undo();
          }}
        >
          元に戻す
        </button>
      </div>
    </div>
  );
}
