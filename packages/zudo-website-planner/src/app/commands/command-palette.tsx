import { computed, flush, For, getScope, Show, signal } from "@takazudo/zfb/zudo-react";
import { openDialog } from "../details/details-state.js";
import { NodeIcon } from "../icons/node-icon.js";
import { ExtraGlyph, isExtraGlyph } from "../map/map-glyphs.js";
import { MarkSwatch } from "../marks/mark-parts.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { isPaletteKey, PALETTE_ARIA_KEYS, SHORTCUTS } from "../ui/shortcuts.js";
import { commandState, COMMAND_GROUPS, recentCommands, rememberCommand, type PaletteItem, type PaletteList } from "./command-state.js";
import { matchItems, moveIndex } from "./match.js";

const LABEL = "コマンドパレット";
const LIST_ID = "zwp-palette-list";

interface Row {
  key: string;
  /** Position over all sections, for the arrow keys and the element id. */
  index: number;
  item: PaletteItem;
}

interface Section {
  id: string;
  label: string;
  rows: Row[];
}

/** An opened second list, and what to come back to. */
interface Level {
  list: PaletteList;
  commandId: string;
  query: string;
  chosen: string | null;
}

const optionId = (index: number) => LIST_ID + "-" + index;

/** Header button for the palette. */
export function PaletteButton(props: { store: PlannerStore }) {
  const { store } = props;
  return (
    <button
      type="button"
      class="zwp-icon-button zwp-palette-button"
      aria-label={LABEL}
      data-zwp-tip={LABEL}
      data-zwp-tip-keys={SHORTCUTS.palette}
      aria-keyshortcuts={PALETTE_ARIA_KEYS}
      aria-haspopup="dialog"
      on:click={() => openDialog(commandState(store).session)}
    >
      <Glyph store={store} name="command" />
    </button>
  );
}

function RowIcon(props: { store: PlannerStore; item: PaletteItem }) {
  const { store, item } = props;
  if (item.markColor) return <MarkSwatch color={item.markColor} />;
  if (item.icon && isExtraGlyph(item.icon)) return <ExtraGlyph name={item.icon} />;
  if (item.icon) return <Glyph store={store} name={item.icon} />;
  return <NodeIcon store={store} id={item.nodeIcon} />;
}

function PaletteContent(props: { store: PlannerStore; dialog: () => HTMLDialogElement; onBack: { current: () => boolean } }) {
  const { store } = props;
  const scope = getScope();
  const commands = commandState(store);
  const inputRef: { current: HTMLInputElement | null } = { current: null };
  const listRef: { current: HTMLDivElement | null } = { current: null };
  const query = signal("");
  const levels = signal<readonly Level[]>([]);
  /** Key of the row chosen with the arrows or the pointer; null follows the first row that can run. */
  const chosen = signal<string | null>(null);

  const all = computed(() => commands.list());
  const level = computed(() => levels.value.at(-1));
  const nested = computed(() => level.value !== undefined);
  const result = computed<{ sections: Section[]; more: number }>(() => {
    const parts: { id: string; label: string; items: readonly PaletteItem[] }[] = [];
    let more = 0;
    if (level.value) {
      const found = level.value.list.search(query.value);
      more = found.more ?? 0;
      parts.push({ id: "list", label: level.value.list.title, items: found.items });
    } else if (query.value.trim()) {
      const items = matchItems(all.value, query.value).map((item) => ({ ...item, detail: item.group }));
      parts.push({ id: "found", label: "検索結果", items });
    } else {
      parts.push({ id: "recent", label: "最近使ったコマンド", items: recentCommands(all.value) });
      for (const { label } of COMMAND_GROUPS) parts.push({ id: label, label, items: all.value.filter(({ group }) => group === label) });
    }
    let index = 0;
    const sections = parts
      .filter(({ items }) => items.length > 0)
      .map(({ id, label, items }) => ({ id, label, rows: items.map((item) => ({ key: id + ":" + item.id, index: index++, item })) }));
    return { sections, more };
  });
  const sections = computed(() => result.value.sections);
  const rows = computed(() => sections.value.flatMap((section) => section.rows));
  const grouped = computed(() => !nested.value && query.value.trim() === "");
  const active = computed(
    () => rows.value.find(({ key }) => key === chosen.value) ?? rows.value.find(({ item }) => !item.disabledReason) ?? rows.value[0],
  );
  const activeIndex = computed(() => active.value?.index ?? -1);
  const none = computed(() => rows.value.length === 0);
  const more = computed(() => result.value.more > 0);
  const status = computed(() => (none.value ? "一致する項目がありません" : rows.value.length + result.value.more + " 件"));

  const show = (next: readonly Level[], text: string, key: string | null) => {
    levels.value = next;
    query.value = text;
    chosen.value = key;
    inputRef.current?.focus();
  };
  const back = () => {
    const last = level.value;
    if (!last) return false;
    show(levels.value.slice(0, -1), last.query, last.chosen);
    return true;
  };
  props.onBack.current = back;

  const run = (row: Row | undefined) => {
    if (!row || row.item.disabledReason) return;
    const { item } = row;
    if (item.children) {
      show([...levels.value, { list: item.children(), commandId: item.id, query: query.value, chosen: row.key }], "", null);
      return;
    }
    rememberCommand(levels.value[0]?.commandId ?? item.id);
    // Closing first gives the focus back, so the command may move it or open another dialog.
    props.dialog().close();
    commands.session.value = 0;
    item.run?.();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // Safari ends the composition before the key that confirmed it arrives; only the key code 229 still tells.
    if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const move = { ArrowDown: "next", ArrowUp: "prev", Home: "first", End: "last" }[event.key] as
      Parameters<typeof moveIndex>[2] | undefined;
    if (move) chosen.value = rows.value[moveIndex(rows.value.length, activeIndex.value, move)]?.key ?? null;
    else if (event.key === "Enter") run(active.value);
    else if (event.key !== "Backspace" || event.repeat || query.value !== "" || !back()) return;
    event.preventDefault();
  };

  let typed = query.value;
  scope.effect(() => {
    if (query.value === typed) return;
    typed = query.value;
    if (listRef.current) listRef.current.scrollTop = 0;
  });
  scope.effect(() => {
    const index = activeIndex.value;
    void flush().then(() => {
      if (scope.abortSignal.aborted) return;
      if (index === 0 && listRef.current) listRef.current.scrollTop = 0;
      else document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
    });
  });
  scope.onActivate(() => {
    inputRef.current?.focus();
    // The on-screen keyboard covers the page without changing its height; only the visual viewport shrinks.
    const viewport = window.visualViewport;
    const measure = () => props.dialog().style.setProperty("--zwp-command-room", (viewport?.height ?? window.innerHeight) + "px");
    measure();
    viewport?.addEventListener("resize", measure);
    return () => viewport?.removeEventListener("resize", measure);
  });

  return (
    <div class="zwp-palette__content">
      <div class="zwp-palette__head">
        <Show when={nested}>
          {() => (
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="コマンドの一覧に戻る"
              data-zwp-tip="コマンドの一覧に戻る"
              on:click={() => void back()}
            >
              <Glyph store={store} name="chevron-left" />
            </button>
          )}
        </Show>
        <input
          ref={inputRef}
          class="zwp-palette__query"
          type="text"
          role="combobox"
          autocomplete="off"
          autocapitalize="off"
          spellcheck={false}
          aria-expanded="true"
          aria-autocomplete="list"
          aria-controls={LIST_ID}
          aria-activedescendant={computed(() => (activeIndex.value < 0 ? null : optionId(activeIndex.value)))}
          aria-label={computed(() => level.value?.list.placeholder ?? "コマンドを検索")}
          placeholder={computed(() => level.value?.list.placeholder ?? "コマンドを検索")}
          modelValue={query}
          on:input={() => {
            chosen.value = null;
          }}
          on:keydown={onKeyDown}
        />
        <button
          type="button"
          class="zwp-icon-button"
          aria-label="閉じる"
          data-zwp-tip="閉じる"
          data-zwp-tip-keys={SHORTCUTS.close}
          on:click={() => props.dialog().close()}
        >
          <Glyph store={store} name="close" />
        </button>
      </div>
      <div
        id={LIST_ID}
        class="zwp-palette__list"
        role="listbox"
        aria-label={computed(() => level.value?.list.title ?? "コマンド")}
        ref={listRef}
        // Keeps the focus, and the on-screen keyboard, with the search field.
        on:mousedown={(event) => event.preventDefault()}
      >
        <For each={sections} by={(section) => section.id + "\u0000" + section.label}>
          {(section) => {
            const labelId = LIST_ID + "-" + section.value.id;
            return (
              <div role="group" aria-labelledby={labelId}>
                <div
                  id={labelId}
                  class={computed(() => (grouped.value || nested.value ? "zwp-palette__group" : "zwp-visually-hidden"))}
                  role="presentation"
                >
                  {section.value.label}
                </div>
                <For
                  each={computed(() => section.value.rows)}
                  by={({ key, index, item }) => JSON.stringify([key, index, item.name, item.detail, item.keys, item.disabledReason])}
                >
                  {(row) => {
                    const { index, item, key } = row.value;
                    const isActive = computed(() => activeIndex.value === index);
                    return (
                      <div
                        id={optionId(index)}
                        class={computed(() => "zwp-palette__row" + (isActive.value ? " zwp-palette__row--active" : ""))}
                        role="option"
                        data-command={item.id}
                        aria-selected={computed(() => (isActive.value ? "true" : "false"))}
                        aria-disabled={item.disabledReason ? "true" : null}
                        on:pointermove={() => {
                          chosen.value = key;
                        }}
                        on:click={() => run(row.value)}
                      >
                        <span class="zwp-palette__icon">
                          <RowIcon store={store} item={item} />
                        </span>
                        <span class="zwp-palette__name">{item.name}</span>
                        <span class="zwp-palette__detail">{item.disabledReason ?? item.detail ?? ""}</span>
                        {item.keys ? <kbd class="zwp-palette__keys">{item.keys}</kbd> : null}
                      </div>
                    );
                  }}
                </For>
              </div>
            );
          }}
        </For>
        <p class="zwp-palette__note" hidden={computed(() => !none.value && !more.value)}>
          {computed(() =>
            none.value ? "一致する項目がありません" : "ほかに " + result.value.more + " 件あります。文字を入力して絞り込めます",
          )}
        </p>
      </div>
      <div class="zwp-palette__foot">
        <span>
          <kbd>↑↓</kbd> 選択
        </span>
        <span>
          <kbd>Enter</kbd> 実行
        </span>
        <span>
          <kbd>Esc</kbd> {computed(() => (nested.value ? "戻る" : "閉じる"))}
        </span>
      </div>
      <div class="zwp-visually-hidden" role="status">
        {status}
      </div>
    </div>
  );
}

/** ⌘K / Ctrl+K: finds and runs commands by name. */
export function CommandPalette(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const { session } = commandState(store);
  const dialog: { current: HTMLDialogElement | null } = { current: null };
  const onBack = { current: () => false };
  // The close event arrives a task late. By then the dialog may be open again, and that opening must stay.
  const onClose = () => {
    if (!dialog.current?.open) session.value = 0;
  };
  scope.effect(() => {
    const open = session.value > 0;
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  });
  scope.onActivate(() => {
    // Capture on the window: the note editor would otherwise take the key first.
    const onKey = (event: KeyboardEvent) => {
      if (!isPaletteKey(event) || event.isComposing) return;
      const open = document.querySelector("dialog[open]");
      if (open && open !== dialog.current) return;
      // Chrome and Firefox move the focus to the address or search bar.
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat) return;
      if (open) dialog.current?.close();
      else openDialog(session);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  const sessions = computed(() => (session.value > 0 ? [{ id: session.value }] : []));
  return (
    <dialog
      ref={dialog}
      class="zwp-dialog zwp-palette"
      aria-label={LABEL}
      on:close={onClose}
      // Reached by the close request of a phone; the Escape key is handled below, before the page sees it.
      on:cancel={(event) => {
        if (event.target === dialog.current && onBack.current()) event.preventDefault();
      }}
      on:keydown={(event) => {
        if (event.key !== "Escape" || event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        event.stopPropagation();
        if (!onBack.current()) dialog.current?.close();
      }}
      on:click={(event) => {
        if (event.target === dialog.current) dialog.current?.close();
      }}
    >
      <For each={sessions} by={(item) => item.id}>
        {() => <PaletteContent store={store} dialog={() => dialog.current!} onBack={onBack} />}
      </For>
    </dialog>
  );
}
