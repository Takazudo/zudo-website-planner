import { computed, Show } from "@takazudo/zfb/zudo-react";
import { MAX_MARKS } from "../../model/index.js";
import { formatCount } from "../collections/collection-glyph.js";
import { ExtraGlyph } from "../map/map-glyphs.js";
import { mapState } from "../map/map-state.js";
import type { PlannerStore } from "../state/store.js";
import { treeState } from "../tree/tree-state.js";
import { Glyph } from "../ui/glyph.js";
import { MarkChips } from "./mark-parts.js";
import { marksState } from "./marks-state.js";
import { SHORTCUTS } from "../ui/shortcuts.js";

/** Marks for the current selection, over the map. Edit mode only. */
export function BulkBar(props: { store: PlannerStore }) {
  const { store } = props;
  const state = marksState(store);
  const map = mapState(store);
  const show = computed(() => store.canEdit.value && (store.selection.value.size > 1 || (state.boxTool.value && state.picked.value)));
  const count = computed(() => state.countText(store.selection.value));
  const hidden = computed(() => [...store.selection.value].filter((id) => !map.drawn.value.has(id)).length);
  const noneHidden = computed(() => hidden.value === 0);
  // Outside the branch the map shows, folding is not what hides a page.
  const { narrowed } = treeState(store);
  const hiddenText = computed(() => "うち " + formatCount(hidden.value) + (narrowed.value ? " は非表示" : " は折りたたみ中"));
  const noLegend = computed(() => state.legend.value.length === 0);
  const full = computed(() => state.legend.value.length >= MAX_MARKS);
  const nothingBelow = computed(() => state.below.value.length === 0);
  const single = computed(() => store.selection.value.size < 2);
  return (
    <Show when={show}>
      {() => (
        <div class="zwp-bulk" role="toolbar" aria-label="選択中のページにマークを付ける">
          <span class="zwp-bulk__count">
            {count}
            <small hidden={noneHidden}>{hiddenText}</small>
          </span>
          <MarkChips store={store} ids={store.selection} />
          <button
            type="button"
            class={computed(() => "zwp-bulk__add" + (noLegend.value ? "" : " zwp-icon-button"))}
            aria-label="マークを追加"
            data-zwp-tip="マークを追加"
            aria-haspopup="dialog"
            disabled={full}
            on:click={() => state.openLegend("add")}
          >
            <Glyph store={store} name="plus" />
            <span hidden={computed(() => !noLegend.value)}>マークを追加</span>
          </button>
          <i class="zwp-sep" />
          <button
            type="button"
            class="zwp-icon-button zwp-bulk__below"
            aria-label="下層のページも選択"
            data-zwp-tip="下層のページも選択"
            disabled={nothingBelow}
            on:click={() => store.selectMany([...store.selection.value, ...state.below.value])}
          >
            <ExtraGlyph name="layout-vertical" />
          </button>
          <button
            type="button"
            class="zwp-icon-button zwp-bulk__clear"
            aria-label="選択を解除"
            data-zwp-tip="選択を解除"
            data-zwp-tip-keys={SHORTCUTS.clear}
            hidden={single}
            on:click={() => state.clearSelection()}
          >
            <Glyph store={store} name="close" />
          </button>
        </div>
      )}
    </Show>
  );
}
