import { computed, Show } from "@takazudo/zfb/zudo-react";
import type { PlannerStore } from "../state/store.js";
import { treeState } from "../tree/tree-state.js";
import { Glyph } from "../ui/glyph.js";
import { mapState, nodeName } from "./map-state.js";

/** Names the branch a narrowed map shows, so a hidden sidebar does not make pages look missing. */
export function MapScope(props: { store: PlannerStore; onClear(): void }) {
  const { store } = props;
  const tree = treeState(store);
  const map = mapState(store);
  const name = computed(() => nodeName(tree.root.value, map.view.value.full));
  return (
    <Show when={tree.narrowed}>
      {() => (
        <div class="zwp-map__float zwp-map__scope" role="group" aria-label="マップの絞り込み">
          <span class="zwp-map__scope-text" data-zwp-tip={computed(() => tree.root.value.title)}>
            <span>「</span>
            <span class="zwp-ellipsis">{name}</span>
            <span>」だけを表示中</span>
          </span>
          <button
            type="button"
            class="zwp-icon-button"
            aria-label="絞り込みを解除"
            data-zwp-tip="絞り込みを解除"
            on:click={() => {
              tree.setScope(null);
              props.onClear();
            }}
          >
            <Glyph store={store} name="close" />
          </button>
        </div>
      )}
    </Show>
  );
}
