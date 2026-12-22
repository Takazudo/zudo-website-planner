import { computed, For, getScope, signal } from "@takazudo/zfb/zudo-react";
import type { EditorPreferences } from "../../config/index.js";
import type { PlannerStore } from "../state/store.js";
import { commandState } from "../commands/command-state.js";
import { Glyph } from "../ui/glyph.js";
import { editorPreferences, resolvePreferences, storageWritable } from "./preferences.js";
import { createMarkdownEditor, type MarkdownEditor } from "./zudo-editor.js";
import { SHORTCUTS } from "../ui/shortcuts.js";

const SAMPLE_TEXT =
  "## 商品一覧\n\n**モジュラーシンセ** と周辺機器を紹介するページです。\n\n- ブランドとキーワードで商品を探せるようにする\n- 商品詳細へのリンクを確認する";

type SelectKey = "family" | "spacing" | "delay";
type RangeKey = "size" | "height";
type CheckKey = "numbers" | "wrap" | "hanging" | "bar" | "spell" | "vim";

const SELECTS: [SelectKey, string, [string, string][]][] = [
  [
    "family",
    "フォント",
    [
      ["mono", "等幅"],
      ["sans", "ゴシック"],
      ["serif", "明朝"],
    ],
  ],
  [
    "spacing",
    "余白",
    [
      ["compact", "狭い"],
      ["regular", "標準"],
      ["spacious", "広い"],
    ],
  ],
  [
    "delay",
    "自動保存（ローカル）",
    [
      ["1", "1 秒"],
      ["3", "3 秒"],
      ["10", "10 秒"],
      ["30", "30 秒"],
    ],
  ],
];
const RANGES: [RangeKey, string, number, number, number][] = [
  ["size", "文字サイズ", 10, 24, 1],
  ["height", "行の高さ", 1.2, 2.4, 0.05],
];
const CHECKS: [CheckKey, string][] = [
  ["numbers", "行番号"],
  ["wrap", "折り返し"],
  ["hanging", "ぶら下げインデント"],
  ["bar", "ステータスバー"],
  ["spell", "スペルチェック"],
  ["vim", "Vim モード"],
];

function optionElement(value: string, label: string) {
  return <option value={value}>{label}</option>;
}

/** Header gear button and the ユーザー設定 dialog for personal editor preferences. */
export function SettingsButton(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const prefs = editorPreferences(store);
  const button: { current: HTMLButtonElement | null } = { current: null };
  const dialog: { current: HTMLDialogElement | null } = { current: null };
  const sampleHost: { current: HTMLDivElement | null } = { current: null };
  const sampleStatus: { current: HTMLDivElement | null } = { current: null };

  const working = signal<EditorPreferences>(prefs.current.value);
  // Each opening or reset rebuilds the uncontrolled controls from `working`.
  const revision = signal(0);
  const controls = computed(() => [{ revision: revision.value }]);
  const storageBlocked = signal(false);
  const storageNote = computed(() =>
    storageBlocked.value
      ? "このブラウザでは設定を保存できません。保存した設定はこのタブにのみ適用されます。"
      : "このブラウザに保存します。プロジェクトのデータには含まれません。",
  );
  const noteClass = computed(() => "zwp-prefs__note" + (storageBlocked.value ? " zwp-prefs__note--warning" : ""));
  const sizeText = computed(() => String(working.value.size));
  const heightText = computed(() => String(working.value.height));

  let sample: MarkdownEditor | null = null;
  let sampleAbort: AbortController | null = null;

  const destroySample = () => {
    sampleAbort?.abort();
    sampleAbort = null;
    sample?.destroy();
    sample = null;
  };

  const preview = () => {
    if (sample) {
      sample.applyPreferences(working.value);
      return;
    }
    if (sampleAbort) return;
    const abort = (sampleAbort = new AbortController());
    createMarkdownEditor(
      {
        parent: sampleHost.current!,
        status: sampleStatus.current!,
        label: "エディター設定のプレビュー",
        text: SAMPLE_TEXT,
        prefs: working.value,
        dark: store.theme.value === "dark",
      },
      abort.signal,
    )
      .then((created) => {
        if (!created) return;
        sample = created;
        // Preferences may have changed while the editor loaded.
        created.applyPreferences(working.value);
      })
      .catch(() => {});
  };

  const open = () => {
    working.value = { ...prefs.current.value };
    storageBlocked.value = !storageWritable();
    revision.value += 1;
    dialog.current!.showModal();
    preview();
  };

  scope.onActivate(() =>
    commandState(store).register(() => [
      {
        id: "open.preferences",
        name: "ユーザー設定",
        icon: "settings",
        keywords: "preferences user settings editor vim font エディター",
        run: open,
      },
    ]),
  );

  const close = () => dialog.current?.close();

  const reset = () => {
    working.value = { ...prefs.defaults };
    revision.value += 1;
    preview();
  };

  const save = () => {
    const stored = prefs.save(working.value);
    if (!stored) storageBlocked.value = true;
    close();
  };

  const onInput = (event: Event) => {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    const name = target.name as keyof EditorPreferences;
    if (!name) return;
    const raw =
      target instanceof HTMLInputElement && target.type === "checkbox"
        ? target.checked
        : target.type === "range" || name === "delay"
          ? Number(target.value)
          : target.value;
    working.value = resolvePreferences({ ...working.value, [name]: raw }, working.value);
    preview();
  };

  scope.effect(() => {
    const dark = store.theme.value === "dark";
    sample?.setDark(dark);
  });
  scope.onCleanup(destroySample);

  return (
    <>
      <button
        type="button"
        class="zwp-icon-button zwp-prefs-button"
        aria-label="ユーザー設定"
        data-zwp-tip="ユーザー設定"
        aria-haspopup="dialog"
        ref={button}
        on:click={open}
      >
        <Glyph store={store} name="settings" />
      </button>
      <dialog
        class="zwp-dialog zwp-prefs"
        aria-labelledby="zwp-prefs-title"
        ref={dialog}
        on:close={() => {
          destroySample();
          button.current?.focus();
        }}
      >
        <div class="zwp-dialog__body">
          <div class="zwp-dialog__head">
            <h2 id="zwp-prefs-title">ユーザー設定</h2>
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="閉じる"
              data-zwp-tip="閉じる"
              data-zwp-tip-keys={SHORTCUTS.close}
              on:click={close}
            >
              <Glyph store={store} name="close" />
            </button>
          </div>
          <div class="zwp-prefs__panes">
            <div>
              <h3 class="zwp-prefs__heading">Markdown エディター</h3>
              <For each={controls} by={(item) => item.revision}>
                {() => {
                  const value = working.value;
                  return (
                    <div class="zwp-prefs__controls" on:input={onInput} on:change={onInput}>
                      {SELECTS.map(([name, label, options]) => (
                        <label class="zwp-prefs__row">
                          {label}
                          <select name={name} defaultValue={String(value[name])}>
                            {options.map(([optionValue, optionLabel]) => optionElement(optionValue, optionLabel))}
                          </select>
                        </label>
                      ))}
                      {RANGES.map(([name, label, min, max, step]) => (
                        <label class="zwp-prefs__row">
                          {label}
                          <input
                            type="range"
                            name={name}
                            min={String(min)}
                            max={String(max)}
                            step={String(step)}
                            value={String(value[name])}
                          />
                          <output>{name === "size" ? sizeText : heightText}</output>
                        </label>
                      ))}
                      {CHECKS.map(([name, label], index) => (
                        <label class={"zwp-prefs__row" + (index === 0 ? " zwp-prefs__row--divided" : "")}>
                          {label}
                          <input type="checkbox" name={name} defaultChecked={value[name]} />
                        </label>
                      ))}
                    </div>
                  );
                }}
              </For>
            </div>
            <div class="zwp-prefs__demo">
              <h3 class="zwp-prefs__heading">プレビュー</h3>
              <div class="zwp-prefs__sample" ref={sampleHost} />
              <div class="zwp-editor-status" ref={sampleStatus} hidden />
              <p class={noteClass} role="status">
                {storageNote}
              </p>
            </div>
          </div>
          <div class="zwp-prefs__actions">
            <button type="button" on:click={reset}>
              アプリの初期値に戻す
            </button>
            <div class="zwp-spacer" />
            <button type="button" on:click={close}>
              キャンセル
            </button>
            <button type="button" class="zwp-prefs__save" on:click={save}>
              保存
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
