import { computed, flush, For, getScope, Show, signal, type Signal } from "@takazudo/zfb/zudo-react";
import { MARK_COLORS, MAX_MARK_LABEL, MAX_MARKS, type MarkColor, type MarkDefinition } from "../../model/index.js";
import { formatCount } from "../collections/collection-glyph.js";
import { ModalDialog } from "../ui/modal-dialog.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { EXAMPLE_MARKS, MARK_COLOR_LABELS, markColorStyle } from "./mark-colors.js";
import { MarkSwatch } from "./mark-parts.js";
import { marksState } from "./marks-state.js";

/** The legend: what each mark means, how many nodes have it, and per mark a highlight toggle and an eye that sets whether the map shows its color. */
function LegendList(props: { store: PlannerStore; close: () => void }) {
  const { store, close } = props;
  const state = marksState(store);
  const empty = computed(() => state.legend.value.length === 0);
  const some = computed(() => !empty.value);
  const readOnly = computed(() => !store.canEdit.value);
  const off = computed(() => state.highlight.value.size === 0);
  const noMatches = computed(() => state.matches.value.length === 0);
  const noneHidden = computed(() => state.hiddenMatches.value === 0);
  const summary = computed(
    () =>
      state.countText(state.matches.value) +
      "を強調中" +
      (noneHidden.value ? "" : "。" + formatCount(state.hiddenMatches.value) + " は折りたたみ中") +
      (state.undrawableMatches.value ? "。" + formatCount(state.undrawableMatches.value) + " はコレクションの一覧にのみ表示" : "") +
      (state.outsideMatches.value ? "。このブランチの外に " + formatCount(state.outsideMatches.value) + " 件" : ""),
  );
  return (
    <>
      <div class="zwp-legend__empty" hidden={some}>
        <p>マークはまだありません。</p>
        <div hidden={readOnly}>
          <button
            type="button"
            class="zwp-outlined"
            on:click={() => {
              state.legendView.value = "add";
            }}
          >
            <Glyph store={store} name="plus" />
            マークを追加
          </button>
          <button
            type="button"
            class="zwp-outlined"
            on:click={() => {
              state.saveLegend(EXAMPLE_MARKS, "例のマークを " + EXAMPLE_MARKS.length + " つ追加しました");
            }}
          >
            例から始める
          </button>
        </div>
      </div>
      <div class="zwp-legend__rows" hidden={empty}>
        <For each={state.legend} by={(mark) => mark.id}>
          {(mark) => {
            const on = computed(() => state.highlight.value.has(mark.value.id));
            const count = computed(() => formatCount(state.countOf(mark.value.id)));
            const offMap = computed(() => state.hiddenOnMap.value.has(mark.value.id));
            const onMap = computed(() => !offMap.value);
            return (
              <div class="zwp-legend__item">
                <button
                  type="button"
                  class="zwp-legend__row"
                  data-mark-id={mark.value.id}
                  style={computed(() => markColorStyle(mark.value.color))}
                  aria-pressed={computed(() => (on.value ? "true" : "false"))}
                  aria-label={computed(() => mark.value.label + "、" + count.value + " ページ")}
                  data-zwp-tip={computed(() => (on.value ? "強調を解除" : "このマークのページを強調"))}
                  on:click={() => state.toggleHighlight(mark.value.id)}
                >
                  <i class="zwp-mark-swatch" aria-hidden="true" />
                  <span class="zwp-legend__label">{computed(() => mark.value.label)}</span>
                  <span class="zwp-legend__count">{count}</span>
                </button>
                <button
                  type="button"
                  class="zwp-icon-button zwp-legend__eye"
                  aria-pressed={computed(() => (onMap.value ? "true" : "false"))}
                  aria-label={computed(() => "「" + mark.value.label + "」の色をマップに表示")}
                  data-zwp-tip={computed(() => (onMap.value ? "マップの色を非表示にする" : "マップに色を表示する"))}
                  on:click={() => state.toggleOnMap(mark.value.id)}
                >
                  <span hidden={offMap}>
                    <Glyph store={store} name="eye" />
                  </span>
                  <span hidden={onMap}>
                    <Glyph store={store} name="eye-off" />
                  </span>
                </button>
              </div>
            );
          }}
        </For>
      </div>
      <div class="zwp-legend__matches" hidden={off}>
        <span role="status">{summary}</span>
        <div>
          <button
            type="button"
            hidden={noneHidden}
            on:click={() => {
              state.openMatches();
              close();
            }}
          >
            開いて表示
          </button>
          <button
            type="button"
            hidden={computed(() => readOnly.value || noMatches.value)}
            on:click={() => {
              store.selectMany(state.matches.value);
              close();
            }}
          >
            すべて選択
          </button>
          <button type="button" on:click={() => state.clearHighlight()}>
            解除
          </button>
        </div>
      </div>
      <div class="zwp-dialog__foot" hidden={computed(() => readOnly.value || empty.value)}>
        <span class="zwp-spacer" />
        <button
          type="button"
          class="zwp-outlined"
          on:click={() => {
            state.legendView.value = "edit";
          }}
        >
          <Glyph store={store} name="pen" />
          凡例を編集
        </button>
      </div>
    </>
  );
}

interface DraftMark {
  id: string;
  color: Signal<MarkColor>;
  label: Signal<string>;
}

const draftOf = (mark: MarkDefinition): DraftMark => ({ id: mark.id, color: signal(mark.color), label: signal(mark.label) });

function newMark(rows: readonly DraftMark[]): DraftMark {
  const used = new Set(rows.map((row) => row.color.value));
  return draftOf({
    id: "mark-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    color: MARK_COLORS.find((color) => !used.has(color)) ?? MARK_COLORS[0],
    label: "",
  });
}

/** Edits a draft of the legend. Nothing is written until 凡例を保存. */
function LegendEditor(props: { store: PlannerStore; close: () => void; add: boolean }) {
  const { store, close } = props;
  const scope = getScope();
  const state = marksState(store);
  const rows = signal<DraftMark[]>(state.legend.value.map(draftOf));
  const coloring = signal("");
  const deleting = signal("");
  const error = signal("");
  const listRef: { current: HTMLDivElement | null } = { current: null };
  const full = computed(() => rows.value.length >= MAX_MARKS);

  const focusIn = (id: string, ...selectors: string[]) =>
    void flush().then(() => {
      if (scope.abortSignal.aborted) return;
      const row = listRef.current?.querySelector(`[data-mark-id="${CSS.escape(id)}"]`);
      selectors
        .map((selector) => row?.querySelector<HTMLElement>(selector + ":not(:disabled)"))
        .find(Boolean)
        ?.focus();
    });
  const add = () => {
    if (full.value) return;
    const row = newMark(rows.value);
    rows.value = [...rows.value, row];
    focusIn(row.id, "input");
  };
  const move = (id: string, delta: -1 | 1) => {
    const next = rows.value.slice();
    const at = next.findIndex((row) => row.id === id);
    next.splice(at + delta, 0, ...next.splice(at, 1));
    rows.value = next;
    const [same, other] = delta < 0 ? ["up", "down"] : ["down", "up"];
    focusIn(id, `[data-move="${same}"]`, `[data-move="${other}"]`);
  };
  const remove = (id: string) => {
    deleting.value = "";
    error.value = "";
    rows.value = rows.value.filter((row) => row.id !== id);
  };
  const recolor = (row: DraftMark, color: MarkColor) => {
    const other = rows.value.find((r) => r !== row && r.color.value === color);
    if (other) other.color.value = row.color.value;
    row.color.value = color;
  };
  const save = () => {
    const next = rows.value.map((row): MarkDefinition => ({ id: row.id, color: row.color.value, label: row.label.value.trim() }));
    const blank = next.find((mark) => !mark.label);
    const twin = next.find((mark, i) => next.findIndex((other) => other.label === mark.label) !== i);
    if (blank || twin) {
      error.value = blank ? "マークの意味を入力してください。" : "「" + twin!.label + "」が重複しています。別の名前にしてください。";
      focusIn((blank ?? twin!).id, "input");
      return;
    }
    const result = state.saveLegend(next, "凡例を保存しました");
    if (result.ok) close();
    else error.value = result.message;
  };
  scope.onActivate(() => {
    if (props.add) add();
    else if (rows.value.length) focusIn(rows.value[0].id, "input");
  });

  return (
    <form
      class="zwp-legend__form"
      novalidate
      on:submit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p class="zwp-mark-note">色と意味を自由に決められます。並び順は凡例とノード上の順番、数字キーの番号になります。</p>
      <div class="zwp-legend__editor" ref={listRef}>
        <For each={rows} by={(row) => row.id}>
          {(item) => {
            const row = item.value;
            const { id } = row;
            const count = state.countOf(id);
            const colorOpen = computed(() => coloring.value === id);
            const confirming = computed(() => deleting.value === id);
            const index = computed(() => rows.value.findIndex((r) => r.id === id));
            return (
              <div class="zwp-legend__edit" data-mark-id={id}>
                <div class="zwp-legend__fields">
                  <button
                    type="button"
                    class="zwp-legend__color"
                    aria-expanded={computed(() => (colorOpen.value ? "true" : "false"))}
                    aria-label={computed(() => "色を選ぶ（" + MARK_COLOR_LABELS[row.color.value] + "）")}
                    data-zwp-tip="色を選ぶ"
                    on:click={() => {
                      deleting.value = "";
                      coloring.value = colorOpen.value ? "" : id;
                    }}
                  >
                    <i class="zwp-mark-swatch" style={computed(() => markColorStyle(row.color.value))} aria-hidden="true" />
                  </button>
                  <input
                    class="zwp-input"
                    aria-label="マークの意味"
                    placeholder="マークの意味"
                    maxlength={MAX_MARK_LABEL}
                    modelValue={row.label}
                    on:input={() => {
                      error.value = "";
                    }}
                  />
                  <span class="zwp-legend__used">{count ? formatCount(count) + " ページ" : "未使用"}</span>
                  <button
                    type="button"
                    class="zwp-icon-button"
                    data-move="up"
                    aria-label="上へ"
                    data-zwp-tip="上へ"
                    disabled={computed(() => index.value === 0)}
                    on:click={() => move(id, -1)}
                  >
                    <Glyph store={store} name="chevron-up" />
                  </button>
                  <button
                    type="button"
                    class="zwp-icon-button"
                    data-move="down"
                    aria-label="下へ"
                    data-zwp-tip="下へ"
                    disabled={computed(() => index.value === rows.value.length - 1)}
                    on:click={() => move(id, 1)}
                  >
                    <Glyph store={store} name="chevron-down" />
                  </button>
                  <button
                    type="button"
                    class="zwp-icon-button"
                    aria-label="マークを削除"
                    data-zwp-tip="マークを削除"
                    on:click={() => {
                      coloring.value = "";
                      if (count) deleting.value = id;
                      else remove(id);
                    }}
                  >
                    <Glyph store={store} name="trash" />
                  </button>
                </div>
                <Show when={colorOpen}>
                  {() => (
                    <div class="zwp-legend__colors" role="group" aria-label="色">
                      {MARK_COLORS.map((color) => {
                        const holder = computed(() => rows.value.find((r) => r !== row && r.color.value === color));
                        const name = MARK_COLOR_LABELS[color];
                        return (
                          <button
                            type="button"
                            data-color={color}
                            aria-pressed={computed(() => (row.color.value === color ? "true" : "false"))}
                            aria-label={name}
                            data-zwp-tip={computed(() =>
                              holder.value ? name + "（「" + (holder.value.label.value || "名前なし") + "」と入れ替え）" : name,
                            )}
                            on:click={() => recolor(row, color)}
                          >
                            <MarkSwatch color={color} />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Show>
                <Show when={confirming}>
                  {() => (
                    <div class="zwp-legend__confirm" role="alert">
                      <span>
                        「{row.label}」は {formatCount(count)} ページで使われています。削除するとページからも外れます。
                      </span>
                      <button type="button" class="zwp-danger" on:click={() => remove(id)}>
                        削除する
                      </button>
                      <button
                        type="button"
                        on:click={() => {
                          deleting.value = "";
                        }}
                      >
                        やめる
                      </button>
                    </div>
                  )}
                </Show>
              </div>
            );
          }}
        </For>
        <div class="zwp-legend__add">
          <button type="button" class="zwp-outlined" disabled={full} on:click={add}>
            <Glyph store={store} name="plus" />
            マークを追加
          </button>
          <span class="zwp-mark-note" hidden={computed(() => !full.value)}>
            マークは {MAX_MARKS} 個までです。
          </span>
        </div>
      </div>
      <p class="zwp-legend__error" role="alert" hidden={computed(() => !error.value)}>
        {error}
      </p>
      <div class="zwp-dialog__foot">
        <span class="zwp-spacer" />
        <button type="button" on:click={close}>
          キャンセル
        </button>
        <button type="submit" class="zwp-primary">
          凡例を保存
        </button>
      </div>
    </form>
  );
}

/** 凡例: lists the marks and, in edit mode, edits them in the same dialog. */
export function LegendDialog(props: { store: PlannerStore }) {
  const { store } = props;
  const state = marksState(store);
  const editing = computed(() => store.canEdit.value && state.legendView.value !== "list");
  const title = computed(() => (editing.value ? "凡例を編集" : "凡例"));
  return (
    <ModalDialog store={store} session={state.legendDialog} title={title} titleId="zwp-legend-title" class="zwp-legend">
      {(close) => (
        <Show when={editing} fallback={() => <LegendList store={store} close={close} />}>
          {() => <LegendEditor store={store} close={close} add={state.legendView.value === "add"} />}
        </Show>
      )}
    </ModalDialog>
  );
}
