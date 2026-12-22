import { computed, For } from "@takazudo/zfb/zudo-react";
import { displayLabel } from "../../model/index.js";
import { formatCount } from "../collections/collection-glyph.js";
import type { PlannerStore } from "../state/store.js";
import { MarkBlock, NodeMarkDots } from "./mark-parts.js";
import { marksState } from "./marks-state.js";

const LIST_LIMIT = 60;

/** Details panel content while several nodes are selected: their marks and which nodes they are. */
export function SelectionDetails(props: { store: PlannerStore }) {
  const { store } = props;
  const state = marksState(store);
  const nodes = computed(() =>
    [...store.selection.value].flatMap((id) => {
      const node = store.index.value.get(id)?.node ?? store.collections.value.get(id)?.collection;
      return node ? [{ id, label: displayLabel(node) }] : [];
    }),
  );
  const shown = computed(() => nodes.value.slice(0, LIST_LIMIT));
  const rest = computed(() => nodes.value.length - shown.value.length);
  return (
    <div class="zwp-details__cols zwp-selection">
      <MarkBlock store={store} ids={store.selection} />
      <section class="zwp-details__block" aria-labelledby="zwp-selection-list">
        <div class="zwp-details__block-head">
          <h3 id="zwp-selection-list" class="zwp-details__heading">
            選択中のページ
          </h3>
          <span class="zwp-spacer" />
          <button
            type="button"
            class="zwp-selection__below"
            disabled={computed(() => state.below.value.length === 0)}
            on:click={() => store.selectMany([...store.selection.value, ...state.below.value])}
          >
            下層も選択
          </button>
        </div>
        <For each={shown} by={(node) => node.id + "\u0000" + node.label}>
          {(node) => (
            <button type="button" class="zwp-details__child" on:click={() => store.select(node.value.id)}>
              <span class="zwp-details__child-label">{node.value.label}</span>
              <NodeMarkDots store={store} id={node.value.id} />
            </button>
          )}
        </For>
        <p class="zwp-mark-note" hidden={computed(() => rest.value === 0)}>
          {computed(() => "ほか " + formatCount(rest.value) + " 件")}
        </p>
      </section>
    </div>
  );
}
