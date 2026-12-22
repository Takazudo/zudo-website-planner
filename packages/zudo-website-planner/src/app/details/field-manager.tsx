import { computed, For, getScope, signal, type Signal } from "@takazudo/zfb/zudo-react";
import { PROPERTY_TYPES, type PropertyType } from "../../model/index.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { detailsState } from "./details-state.js";
import { ModalDialog } from "../ui/modal-dialog.js";
import { draftsFromSettings, PROPERTY_TYPE_LABELS, settingsFromDrafts, strictConflicts, type FieldDraft } from "./property-format.js";
import { commitSettingsWithRemoval } from "./settings-commit.js";

interface RowState {
  id: number;
  original?: string;
  key: Signal<string>;
  label: Signal<string>;
  type: Signal<string>;
  required: Signal<boolean>;
  options: Signal<string>;
}

let rowSeq = 0;
const rowState = (draft?: FieldDraft): RowState => ({
  id: ++rowSeq,
  original: draft?.original,
  key: signal(draft?.key ?? ""),
  label: signal(draft?.label ?? ""),
  type: signal<string>(draft?.type ?? "text"),
  required: signal(draft?.required ?? false),
  options: signal(draft?.options ?? ""),
});

interface Conflict {
  key: string;
  pages: string[];
}

function ManagerContent(props: { store: PlannerStore; close: () => void }) {
  const { store, close } = props;
  const scope = getScope();
  const settings = store.project.value.settings;
  const rows = signal<RowState[]>(draftsFromSettings(settings).map(rowState));
  const allowUnknown = signal(settings?.allowUnknown !== false);
  const error = signal("");
  const conflicts = signal<Conflict[]>([]);
  const rowsRef: { current: HTMLDivElement | null } = { current: null };
  const noRows = computed(() => rows.value.length === 0);
  const noConflicts = computed(() => conflicts.value.length === 0);
  // Any edit invalidates a pending conflict decision.
  scope.effect(() => {
    for (const row of rows.value) {
      void row.key.value;
      void row.type.value;
    }
    void allowUnknown.value;
    conflicts.value = [];
  });

  const collect = () =>
    settingsFromDrafts(
      settings,
      rows.value.map((row) => ({
        original: row.original,
        key: row.key.value,
        label: row.label.value,
        type: row.type.value as PropertyType,
        required: row.required.value,
        options: row.options.value,
      })),
      allowUnknown.value,
    );

  const save = (removeConflicts: boolean) => {
    if (!store.canEdit.value) return;
    const draft = collect();
    if (!draft.ok) {
      error.value = draft.message;
      return;
    }
    const found = strictConflicts(store.project.value, draft.settings, draft.renames);
    if (found.size && !removeConflicts) {
      error.value = "";
      conflicts.value = [...found].map(([key, pages]) => ({ key, pages }));
      return;
    }
    const result = commitSettingsWithRemoval(store, draft.settings, draft.renames, removeConflicts ? [...found.keys()] : []);
    if (result.ok) close();
    else error.value = result.message;
  };

  const addRow = () => {
    const row = rowState();
    rows.value = [...rows.value, row];
    queueMicrotask(() => {
      const inputs = rowsRef.current?.querySelectorAll<HTMLInputElement>(".zwp-fields__key");
      inputs?.[inputs.length - 1]?.focus();
    });
  };

  const description =
    store.project.value.name + " の全ページに適用します。キーを変更すると既存値も移動します。定義を削除しても値は残ります。";
  const pageTitle = (id: string) => store.index.value.get(id)?.node.title ?? id;

  return (
    <>
      <p class="zwp-fields__desc">{description}</p>
      <div class="zwp-fields__rows" ref={rowsRef}>
        <p class="zwp-fields__empty" hidden={computed(() => !noRows.value)}>
          プロパティは未定義です。
        </p>
        <For each={rows} by={(row) => row.id}>
          {(item) => {
            const row = item.value;
            const notSelect = computed(() => row.type.value !== "select");
            const n = row.id;
            return (
              <div class="zwp-fields__row">
                <label class="zwp-field">
                  <span class="zwp-field__label">キー</span>
                  <input class="zwp-input zwp-fields__key" placeholder="例：owner" modelValue={row.key} />
                </label>
                <label class="zwp-field">
                  <span class="zwp-field__label">表示名</span>
                  <input class="zwp-input" placeholder="キーと同じ" modelValue={row.label} />
                </label>
                <label class="zwp-field">
                  <span class="zwp-field__label">型</span>
                  <select class="zwp-input" modelValue={row.type}>
                    {PROPERTY_TYPES.map((t) => (
                      <option value={t}>{PROPERTY_TYPE_LABELS[t]}</option>
                    ))}
                  </select>
                </label>
                <label class="zwp-field zwp-fields__required">
                  <span class="zwp-field__label">必須</span>
                  <input type="checkbox" modelChecked={row.required} />
                </label>
                <button
                  type="button"
                  class="zwp-icon-button zwp-fields__remove"
                  aria-label="定義を削除"
                  data-zwp-tip="定義を削除"
                  on:click={() => {
                    rows.value = rows.value.filter((r) => r.id !== n);
                  }}
                >
                  <Glyph store={store} name="trash" />
                </button>
                <label class="zwp-field zwp-fields__options" hidden={notSelect}>
                  <span class="zwp-field__label">選択肢（1行に1つ）</span>
                  <textarea class="zwp-input zwp-input--area" modelValue={row.options} />
                </label>
              </div>
            );
          }}
        </For>
      </div>
      <div class="zwp-fields__tools">
        <button type="button" class="zwp-outlined" on:click={addRow}>
          <Glyph store={store} name="plus" />
          項目を追加
        </button>
      </div>
      <label class="zwp-fields__check">
        <input type="checkbox" modelChecked={allowUnknown} />
        定義にないキーも許可する
      </label>
      <div class="zwp-fields__conflict" role="alert" hidden={noConflicts}>
        <p>
          定義にないキーの値が残っています。このままでは保存できません。値を削除するか、定義に戻すか、「定義にないキーも許可する」をオンにしてください。
        </p>
        <ul>
          <For each={conflicts} by={(c) => c.key}>
            {(c) => (
              <li>
                <code>{c.value.key}</code>
                {" — " +
                  c.value.pages.length +
                  " ページ（" +
                  c.value.pages.slice(0, 3).map(pageTitle).join("、") +
                  (c.value.pages.length > 3 ? " ほか" : "") +
                  "）"}
              </li>
            )}
          </For>
        </ul>
        <button type="button" class="zwp-danger" on:click={() => save(true)}>
          これらの値を削除して保存
        </button>
      </div>
      <div class="zwp-prop-form__error" role="alert" hidden={computed(() => !error.value)}>
        {error}
      </div>
      <div class="zwp-dialog__foot">
        <span class="zwp-spacer" />
        <button type="button" on:click={close}>
          キャンセル
        </button>
        <button type="button" class="zwp-primary" on:click={() => save(false)}>
          設定を保存
        </button>
      </div>
    </>
  );
}

/** プロパティ設定: project-wide property definitions. */
export function FieldManager(props: { store: PlannerStore }) {
  const { store } = props;
  const session = detailsState(store).fieldManager;
  getScope().effect(() => {
    if (!store.canEdit.value) session.value = 0;
  });
  return (
    <ModalDialog store={store} session={session} title="プロパティ設定" titleId="zwp-fields-title" class="zwp-fields">
      {(close) => <ManagerContent store={store} close={close} />}
    </ModalDialog>
  );
}
