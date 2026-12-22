import { computed, For, getScope, Show, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import {
  isSafeHttpUrl,
  type JsonValue,
  type NodeProp,
  type PlannerNode,
  type PropertyDefinition,
  type PropertyType,
} from "../../model/index.js";
import type { PlannerStore } from "../state/store.js";
import { ExtraGlyph } from "../map/map-glyphs.js";
import { Glyph } from "../ui/glyph.js";
import { detailsState, openDialog } from "./details-state.js";
import {
  inputText,
  movedProp,
  parseInput,
  PROPERTY_TYPE_LABELS,
  propertyType,
  urlLabel,
  valueText,
  withoutProp,
  withProp,
} from "./property-format.js";

export const TYPE_GLYPHS: Record<PropertyType, string> = {
  text: "type",
  url: "link",
  select: "circle-chevron",
  number: "calculator",
  boolean: "check",
  json: "code",
};

interface RowItem {
  key: string;
  index: number;
  value: JsonValue;
  type: PropertyType;
  label: string;
  required: boolean;
  editable: boolean;
}

function PropValue(props: { store: PlannerStore; item: RowItem; onEdit: () => void }) {
  const { store, item } = props;
  if (item.type === "url" && isSafeHttpUrl(item.value)) {
    return (
      <a class="zwp-prop__url" href={item.value} data-zwp-tip={item.value} target="_blank" rel="noopener noreferrer">
        <span class="zwp-ellipsis">{urlLabel(item.value)}</span>
        <Glyph store={store} name="external-link" />
      </a>
    );
  }
  const text = valueText(item.type, item.value);
  const content = item.type === "select" ? <span class="zwp-prop__chip">{text}</span> : text;
  if (!item.editable) return <span class="zwp-prop__text">{content}</span>;
  return (
    <button type="button" class="zwp-prop__plain" data-zwp-tip={item.label + "を編集"} on:click={props.onEdit}>
      {content}
    </button>
  );
}

interface FormProps {
  store: PlannerStore;
  node: ReadonlySignal<PlannerNode>;
  index: number;
  onDone: () => void;
}

/** Add or edit one property. Nothing is written until 保存/追加; Escape or 取消 discards the input. */
function PropertyForm(props: FormProps) {
  const { store, index, onDone } = props;
  const scope = getScope();
  const nodeId = props.node.value.id;
  const list = props.node.value.props ?? [];
  const adding = index < 0;
  const current: NodeProp = list[index] ?? { key: "", value: "" };
  const settings = store.project.value.settings ?? {};
  const fields = (settings.properties ?? []).filter((f) => f.key === current.key || !list.some((p) => p.key === f.key));
  const known = fields.findIndex((f) => f.key === current.key && !adding);
  const free = settings.allowUnknown !== false;
  const error = signal("");
  const noError = computed(() => error.value === "");

  if (!free && !fields.length) {
    return (
      <div class="zwp-prop-form zwp-prop-form--empty">
        <p class="zwp-details__muted">追加できる項目がありません。設定で項目を定義してください。</p>
        <div class="zwp-prop-form__bar">
          <span class="zwp-spacer" />
          <button type="button" on:click={onDone}>
            取消
          </button>
        </div>
      </div>
    );
  }

  const choice = signal(known >= 0 ? "f" + known : free ? "custom" : "f0");
  const freeType = signal<string>(typeof current.value === "string" ? "text" : "json");
  const definition = computed<PropertyDefinition | undefined>(() =>
    choice.value.startsWith("f") ? fields[Number(choice.value.slice(1))] : undefined,
  );
  const type = computed<PropertyType>(() => definition.value?.type ?? (freeType.value === "json" ? "json" : "text"));
  const custom = computed(() => !definition.value);
  const builtin = computed(() => Boolean(definition.value));
  const freeKey = signal(known >= 0 ? "" : current.key);
  const freeKeyRef: { current: HTMLInputElement | null } = { current: null };
  const control: { element: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null } = { element: null };
  const valueKinds = computed(() => [{ id: choice.value + "\u0000" + type.value, def: definition.value, type: type.value }]);

  const commit = (props: NodeProp[]) => {
    const result = store.commitPage({ id: nodeId, props: props.length ? props : null });
    if (result.ok) onDone();
    else error.value = result.message;
  };
  const onSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const def = definition.value;
    const key = def?.key ?? freeKey.value.trim();
    if (!key) {
      error.value = "キーを入力してください。";
      return;
    }
    if (!def && (settings.properties ?? []).some((f) => f.key === key)) {
      error.value = "定義済みのキーです。既存の項目を編集するか、一覧から選んでください。";
      return;
    }
    const parsed = parseInput(type.value, control.element?.value ?? "");
    if (!parsed.ok) {
      error.value = parsed.message;
      return;
    }
    commit(withProp(list, index, { key, value: parsed.value }));
  };
  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      onDone();
    }
  };
  scope.onActivate(() => {
    queueMicrotask(() => {
      const target = adding && custom.value ? freeKeyRef.current : control.element;
      target?.focus({ preventScroll: true });
      target?.closest(".zwp-prop-form")?.scrollIntoView({ block: "nearest" });
    });
  });

  return (
    <form
      class="zwp-prop-form"
      novalidate
      on:submit={onSubmit}
      on:keydown={onKeydown}
      aria-label={adding ? "プロパティを追加" : "プロパティを編集"}
    >
      <label class="zwp-field">
        <span class="zwp-field__label">プロパティ</span>
        <select class="zwp-input" modelValue={choice}>
          {fields.map((f, i) => (
            <option value={"f" + i}>{f.label || f.key}</option>
          ))}
          {free ? <option value="custom">自由なキー</option> : null}
        </select>
      </label>
      <div class="zwp-prop-form__custom" hidden={builtin}>
        <label class="zwp-field">
          <span class="zwp-field__label">キー</span>
          <input ref={freeKeyRef} class="zwp-input" placeholder="例：デザインURL" modelValue={freeKey} />
        </label>
        <label class="zwp-field">
          <span class="zwp-field__label">値の形式</span>
          <select class="zwp-input" modelValue={freeType}>
            <option value="text">テキスト</option>
            <option value="json">JSON</option>
          </select>
        </label>
      </div>
      <For each={valueKinds} by={(kind) => kind.id}>
        {(kind) => {
          const { def, type: t } = kind.value;
          const ref: { current: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null } = { current: null };
          getScope().onActivate(() => {
            control.element = ref.current;
            error.value = "";
          });
          const initial = def && def.key !== current.key ? undefined : current.value;
          const text = inputText(t, initial, adding);
          const caption = (def ? def.key + " · " : "") + PROPERTY_TYPE_LABELS[t];
          let input;
          if (t === "select" || t === "boolean") {
            const options = t === "select" ? (def?.options ?? []) : ["true", "false"];
            const selected = options.includes(text) ? text : options[0];
            input = (
              <select ref={ref as never} class="zwp-input" defaultValue={selected}>
                {options.map((o) => (
                  <option value={o}>{t === "boolean" ? (o === "true" ? "はい" : "いいえ") : o}</option>
                ))}
              </select>
            );
          } else if (t === "text" || t === "json") {
            input = (
              <textarea
                ref={ref as never}
                class="zwp-input zwp-input--area"
                placeholder={t === "json" ? '例：["one", "two"]' : "値を入力"}
                defaultValue={text}
              />
            );
          } else if (t === "url") {
            input = <input ref={ref as never} class="zwp-input" type="url" placeholder="https://" defaultValue={text} />;
          } else {
            input = <input ref={ref as never} class="zwp-input" type="number" step="any" placeholder="0" value={text} />;
          }
          return (
            <label class="zwp-field zwp-prop-form__value">
              <span class="zwp-field__label">{caption}</span>
              {input}
            </label>
          );
        }}
      </For>
      <div class="zwp-prop-form__error" role="alert" hidden={noError}>
        {error}
      </div>
      <div class="zwp-prop-form__bar">
        {adding ? null : (
          <>
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="削除"
              data-zwp-tip="削除"
              on:click={() => commit(withoutProp(list, index))}
            >
              <Glyph store={store} name="trash" />
            </button>
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="上へ移動"
              data-zwp-tip="上へ移動"
              disabled={index === 0}
              on:click={() => commit(movedProp(list, index, -1))}
            >
              <Glyph store={store} name="chevron-up" />
            </button>
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="下へ移動"
              data-zwp-tip="下へ移動"
              disabled={index === list.length - 1}
              on:click={() => commit(movedProp(list, index, 1))}
            >
              <Glyph store={store} name="chevron-down" />
            </button>
          </>
        )}
        <span class="zwp-spacer" />
        <button type="button" on:click={onDone}>
          取消
        </button>
        <button type="submit" class="zwp-primary">
          {adding ? "追加" : "保存"}
        </button>
      </div>
    </form>
  );
}

export function PropertySection(props: { store: PlannerStore; node: ReadonlySignal<PlannerNode> }) {
  const { store, node } = props;
  const scope = getScope();
  /** Index being edited: -1 adds, null when no form is open. */
  const editing = signal<number | null>(null);
  scope.effect(() => {
    if (!store.canEdit.value) editing.value = null;
  });
  const rows = computed<RowItem[]>(() => {
    const defs = new Map((store.project.value.settings?.properties ?? []).map((d) => [d.key, d]));
    const editable = store.canEdit.value;
    return (node.value.props ?? []).map((p, index) => {
      const def = defs.get(p.key);
      return {
        key: p.key,
        index,
        value: p.value,
        type: propertyType(def, p.value),
        label: def?.label || p.key,
        required: def?.required === true,
        editable,
      };
    });
  });
  const empty = computed(() => rows.value.length === 0);
  const forms = computed(() =>
    editing.value === null ? [] : [{ id: String(editing.value) + ":" + store.project.value.name, index: editing.value }],
  );
  const addHidden = computed(() => !store.canEdit.value || editing.value !== null);
  const close = () => {
    editing.value = null;
  };
  return (
    <section class="zwp-details__block zwp-props" aria-labelledby="zwp-details-props">
      <div class="zwp-details__block-head">
        <h3 id="zwp-details-props" class="zwp-details__heading">
          プロパティ
        </h3>
        <span class="zwp-spacer" />
        <Show when={store.canEdit}>
          {() => (
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="プロパティ設定"
              data-zwp-tip="プロパティ設定"
              aria-haspopup="dialog"
              on:click={() => openDialog(detailsState(store).fieldManager)}
            >
              <Glyph store={store} name="settings" />
            </button>
          )}
        </Show>
      </div>
      <p class="zwp-details__muted" hidden={computed(() => !empty.value)}>
        プロパティはまだありません
      </p>
      <div class="zwp-props__list">
        <For each={rows} by={(row) => JSON.stringify([row.key, row.index, row.value, row.type, row.label, row.required, row.editable])}>
          {(row) => {
            const item = row.value;
            const edit = () => {
              editing.value = item.index;
            };
            return (
              <div class="zwp-prop">
                <div class="zwp-prop__key" data-zwp-tip={item.key}>
                  {item.type === "select" ? <ExtraGlyph name="circle-chevron" /> : <Glyph store={store} name={TYPE_GLYPHS[item.type]} />}
                  <span>
                    {item.label}
                    {item.required ? " *" : ""}
                  </span>
                </div>
                <div class="zwp-prop__value">
                  <PropValue store={store} item={item} onEdit={edit} />
                </div>
                {item.editable ? (
                  <button
                    type="button"
                    class="zwp-icon-button zwp-prop__edit"
                    aria-label={item.label + "を編集"}
                    data-zwp-tip={item.label + "を編集"}
                    on:click={edit}
                  >
                    <Glyph store={store} name="pen" />
                  </button>
                ) : null}
              </div>
            );
          }}
        </For>
      </div>
      <For each={forms} by={(form) => form.id}>
        {(form) => <PropertyForm store={store} node={node} index={form.value.index} onDone={close} />}
      </For>
      <button
        type="button"
        class="zwp-details__quiet zwp-props__add"
        hidden={addHidden}
        on:click={() => {
          editing.value = -1;
        }}
      >
        <Glyph store={store} name="plus" />
        プロパティを追加
      </button>
    </section>
  );
}
