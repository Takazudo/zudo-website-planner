import { computed, For, getScope, type Child, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "./glyph.js";
import { SHORTCUTS } from "./shortcuts.js";

/**
 * Native modal dialog driven by a session counter (0 = closed). Each opening
 * builds the content fresh, so abandoned input never leaks into the next one.
 */
export function ModalDialog(props: {
  store: PlannerStore;
  session: Signal<number>;
  title: string | ReadonlySignal<string>;
  titleId: string;
  class: string;
  children: (close: () => void) => Child;
}) {
  const { session } = props;
  const dialog: { current: HTMLDialogElement | null } = { current: null };
  const close = () => {
    session.value = 0;
  };
  // The close event arrives a task late. By then the dialog may be open again, and that opening must stay.
  const onClose = () => {
    if (!dialog.current?.open) session.value = 0;
  };
  getScope().effect(() => {
    const open = session.value > 0;
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  });
  const sessions = computed(() => (session.value > 0 ? [{ id: session.value }] : []));
  return (
    <dialog ref={dialog} class={"zwp-dialog " + props.class} aria-labelledby={props.titleId} on:close={onClose}>
      <div class="zwp-dialog__body">
        <div class="zwp-dialog__head">
          <h2 id={props.titleId}>{props.title}</h2>
          <button
            type="button"
            class="zwp-icon-button"
            aria-label="閉じる"
            data-zwp-tip="閉じる"
            data-zwp-tip-keys={SHORTCUTS.close}
            on:click={close}
          >
            <Glyph store={props.store} name="close" />
          </button>
        </div>
        <For each={sessions} by={(item) => item.id}>
          {() => props.children(close)}
        </For>
      </div>
    </dialog>
  );
}
