import { computed, For, Show, type Child, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import type { MarkDefinition } from "../../model/index.js";
import { formatCount } from "../collections/collection-glyph.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { markColorStyle } from "./mark-colors.js";
import { marksState } from "./marks-state.js";

const markKey = (mark: MarkDefinition) => mark.id + "\u0000" + mark.color + "\u0000" + mark.label;

export function MarkSwatch(props: { color: MarkDefinition["color"]; children?: Child }) {
  return (
    <span class={"zwp-mark-swatch zwp-mark-swatch--" + props.color} style={markColorStyle(props.color)} aria-hidden="true">
      {props.children}
    </span>
  );
}

/** Decorative color dots. The element around them carries the names. */
export function MarkDots(props: { marks: ReadonlySignal<readonly MarkDefinition[]>; class?: string }) {
  const { marks } = props;
  const none = computed(() => marks.value.length === 0);
  const names = computed(() => marks.value.map((mark) => mark.label).join("、"));
  return (
    <span class={"zwp-mark-dots" + (props.class ? " " + props.class : "")} data-zwp-tip={names} hidden={none} aria-hidden="true">
      <For each={marks} by={markKey}>
        {(mark) => <i style={markColorStyle(mark.value.color)} />}
      </For>
    </span>
  );
}

/** The marks of one page or collection as dots, for rows in the tree and in lists. */
export function NodeMarkDots(props: { store: PlannerStore; id: string }) {
  const state = marksState(props.store);
  return <MarkDots marks={computed(() => state.marksOf(props.id))} />;
}

/** The marks folded away inside a node, with the number of marked nodes. */
export function HiddenMarks(props: { hidden: ReadonlySignal<{ marks: MarkDefinition[]; count: number }> }) {
  const has = computed(() => props.hidden.value.count > 0);
  return (
    <Show when={has}>
      {() => (
        <span class="zwp-node__hidden-marks" aria-hidden="true">
          <MarkDots marks={computed(() => props.hidden.value.marks)} />
          {computed(() => formatCount(props.hidden.value.count))}
        </span>
      )}
    </Show>
  );
}

/** The solid bar along the bottom edge of a marked card, one equal part per mark. */
export function MarkBar(props: { marks: ReadonlySignal<readonly MarkDefinition[]> }) {
  const has = computed(() => props.marks.value.length > 0);
  return (
    <Show when={has}>
      {() => (
        <span class="zwp-mark-bar" aria-hidden="true">
          <For each={props.marks} by={markKey}>
            {(mark) => <i style={markColorStyle(mark.value.color)} />}
          </For>
        </span>
      )}
    </Show>
  );
}

/** Mark names printed on a node, when マーク名を表示 is on. */
export function MarkNames(props: { marks: ReadonlySignal<readonly MarkDefinition[]>; on: ReadonlySignal<boolean> }) {
  const show = computed(() => props.on.value && props.marks.value.length > 0);
  return (
    <Show when={show}>
      {() => (
        <span class="zwp-mark-names">
          <For each={props.marks} by={markKey}>
            {(mark) => <span style={markColorStyle(mark.value.color)}>{mark.value.label}</span>}
          </For>
        </span>
      )}
    </Show>
  );
}

/**
 * One checkbox per mark for a set of nodes: checked, unchecked or mixed. The
 * number is the key that toggles the mark for the selection.
 */
export function MarkChips(props: { store: PlannerStore; ids: ReadonlySignal<Iterable<string>> }) {
  const { store, ids } = props;
  const state = marksState(store);
  const rows = computed(() => state.legend.value.map((mark, index) => ({ mark, number: index + 1 })));
  return (
    <For each={rows} by={(row) => row.number + "\u0000" + markKey(row.mark)}>
      {(row) => {
        const { mark, number } = row.value;
        const presence = computed(() => state.presence(mark.id, ids.value));
        const notMixed = computed(() => presence.value !== "mixed");
        const mixed = computed(() => presence.value === "mixed");
        return (
          <button
            type="button"
            role="checkbox"
            class="zwp-mark-chip"
            data-mark-id={mark.id}
            style={markColorStyle(mark.color)}
            aria-checked={presence}
            aria-label={mark.label}
            data-zwp-tip={computed(() => mark.label + (presence.value === "true" ? "を外す" : "を付ける"))}
            data-zwp-tip-keys={String(number)}
            on:click={() => state.toggleMark(mark.id, ids.value)}
          >
            <MarkSwatch color={mark.color}>
              <span hidden={mixed}>
                <Glyph store={store} name="check" />
              </span>
              <span hidden={notMixed}>
                <Glyph store={store} name="minus" />
              </span>
            </MarkSwatch>
            <span class="zwp-mark-chip__label">{mark.label}</span>
            <kbd aria-hidden="true">{number}</kbd>
          </button>
        );
      }}
    </For>
  );
}

/** The マーク block of the details panel, for one node or a selection. Read mode lists the marks without controls. */
export function MarkBlock(props: { store: PlannerStore; ids: ReadonlySignal<Iterable<string>> }) {
  const { store, ids } = props;
  const state = marksState(store);
  const canEdit = store.canEdit;
  const empty = computed(() => state.legend.value.length === 0);
  const own = computed(() => state.legend.value.filter((mark) => state.presence(mark.id, ids.value) !== "false"));
  const noOwn = computed(() => own.value.length === 0);
  const nothing = computed(() => empty.value && !canEdit.value);
  const noPen = computed(() => empty.value || !canEdit.value);
  return (
    <section class="zwp-details__block zwp-mark-block" aria-label="マーク" hidden={nothing}>
      <div class="zwp-details__block-head">
        <h3 class="zwp-details__heading">マーク</h3>
        <span class="zwp-spacer" />
        <button
          type="button"
          class="zwp-icon-button"
          aria-label="凡例を編集"
          data-zwp-tip="凡例を編集"
          aria-haspopup="dialog"
          hidden={noPen}
          on:click={() => state.openLegend("edit")}
        >
          <Glyph store={store} name="pen" />
        </button>
      </div>
      <Show
        when={canEdit}
        fallback={() => (
          <div class="zwp-mark-block__chips">
            <For each={own} by={markKey}>
              {(mark) => (
                <span class="zwp-mark-chip zwp-mark-chip--static" style={markColorStyle(mark.value.color)}>
                  <MarkSwatch color={mark.value.color} />
                  <span class="zwp-mark-chip__label">{mark.value.label}</span>
                </span>
              )}
            </For>
            <span class="zwp-mark-note" hidden={computed(() => !noOwn.value)}>
              マークはありません
            </span>
          </div>
        )}
      >
        {() => (
          <div class="zwp-mark-block__chips">
            <MarkChips store={store} ids={ids} />
            <button
              type="button"
              class="zwp-outlined"
              aria-haspopup="dialog"
              hidden={computed(() => !empty.value)}
              on:click={() => state.openLegend("add")}
            >
              <Glyph store={store} name="plus" />
              マークを追加
            </button>
          </div>
        )}
      </Show>
    </section>
  );
}
