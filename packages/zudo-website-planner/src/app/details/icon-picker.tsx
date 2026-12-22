import { computed, For, getScope, signal } from "@takazudo/zfb/zudo-react";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { detailsState } from "./details-state.js";
import { ModalDialog } from "../ui/modal-dialog.js";

export interface IconChoice {
  id: string;
  label: string;
}

/** Icon ids matching a query against id, Japanese label and English terms. */
export function filterIcons(icons: PlannerStore["icons"]["icons"], query: string): IconChoice[] {
  const term = query.trim().toLowerCase();
  return Object.entries(icons)
    .filter(([id, entry]) => !term || id.includes(term) || entry.label.toLowerCase().includes(term) || entry.terms.includes(term))
    .map(([id, entry]) => ({ id, label: entry.label }));
}

function PickerContent(props: { store: PlannerStore; close: () => void }) {
  const { store, close } = props;
  const scope = getScope();
  const pageId = store.selectedId.value;
  const query = signal("");
  const error = signal("");
  const searchRef: { current: HTMLInputElement | null } = { current: null };
  const current = computed(() => store.index.value.get(pageId)?.node.icon);
  const list = computed(() => filterIcons(store.icons.icons, query.value));
  const none = computed(() => list.value.length > 0);
  const info = computed(() => {
    const id = current.value;
    const known = id ? Object.hasOwn(store.icons.icons, id) : false;
    return "Zudo Icons  ·  " + list.value.length + " 件　現在の ID　" + (id ? id + (known ? "" : "（未登録）") : "なし");
  });
  const assign = (id: string | null) => {
    const result = store.commitPage({ id: pageId, icon: id }, { immediate: true });
    if (result.ok) close();
    else error.value = result.message;
  };
  scope.onActivate(() => {
    searchRef.current?.focus();
  });
  return (
    <>
      <div class="zwp-icon-picker__search">
        <label class="zwp-search">
          <Glyph store={store} name="search" />
          <input ref={searchRef} type="search" placeholder="名前や ID で検索" aria-label="アイコンを検索" autofocus modelValue={query} />
        </label>
        <button type="button" class="zwp-outlined" on:click={() => assign(null)}>
          アイコンなし
        </button>
      </div>
      <div class="zwp-icon-picker__grid" role="group" aria-label="アイコン">
        <For each={list} by={(item) => item.id}>
          {(item) => {
            const { id, label } = item.value;
            const pressed = computed(() => (current.value === id ? "true" : "false"));
            return (
              <button type="button" data-icon-id={id} aria-pressed={pressed} data-zwp-tip={label + " / " + id} on:click={() => assign(id)}>
                <span class="zwp-icon-picker__art" aria-hidden="true" rawHtml={store.icons.icons[id].svg} />
                <span class="zwp-icon-picker__label">{label}</span>
              </button>
            );
          }}
        </For>
        <p class="zwp-icon-picker__empty" hidden={none}>
          一致するアイコンがありません。
        </p>
      </div>
      <div class="zwp-icon-picker__info">{info}</div>
      <div class="zwp-prop-form__error" role="alert" hidden={computed(() => !error.value)}>
        {error}
      </div>
    </>
  );
}

/** ページのアイコン: choose a zudo-icons subject for the selected page. Selection saves immediately. */
export function IconPicker(props: { store: PlannerStore }) {
  const { store } = props;
  const session = detailsState(store).iconPicker;
  getScope().effect(() => {
    if (!store.canEdit.value) session.value = 0;
  });
  return (
    <ModalDialog store={store} session={session} title="ページのアイコン" titleId="zwp-icon-picker-title" class="zwp-icon-picker">
      {(close) => <PickerContent store={store} close={close} />}
    </ModalDialog>
  );
}
