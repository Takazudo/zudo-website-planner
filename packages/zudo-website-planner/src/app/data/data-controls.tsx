import { computed, For, getScope, Show, signal, type Child } from "@takazudo/zfb/zudo-react";
import {
  changeSetInstructions,
  countChanges,
  createChangeSet,
  parseProject,
  projectInstructions,
  serializeProject,
  validateProject,
  type ChangeSet,
  type PlannerProject,
} from "../../model/index.js";
import { openProjectNoteEditor } from "../editor/project-note.js";
import type { PlannerStore } from "../state/store.js";
import { commandState, type Command } from "../commands/command-state.js";
import { Glyph } from "../ui/glyph.js";
import { localController, pendingChanges, rebaseProject } from "./persistence.js";
import { draftEntries, projectFileName, reviewEntries, type ReviewEntry } from "./review.js";
import { SHORTCUTS } from "../ui/shortcuts.js";

type DialogRef = { current: HTMLDialogElement | null };

async function copyText(text: string, host: Element | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API needs a secure context or permission; fall back to a selection copy inside the open dialog.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "absolute";
    area.style.opacity = "0";
    (host ?? document.body).append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function downloadJson(text: string, name: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

const COPY_FAILED = "コピーできませんでした。ブラウザの権限を確認してください。";

/**
 * Save status (local), change count (published), the review dialog and the sitemap data dialog.
 * `between` renders between the status and the data button, matching the R07 header order.
 */
export function DataControls(props: { store: PlannerStore; between?: Child }) {
  const { store } = props;
  const scope = getScope();
  const local = store.environment === "local";
  const reviewRef: DialogRef = { current: null };
  const dataRef: DialogRef = { current: null };

  scope.effect(() => {
    // Leaving edit mode sends whatever is still waiting (R07 setMode).
    if (store.viewMode.value === "read") void store.persistence.flush();
  });
  scope.onActivate(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") void store.persistence.flush();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  });

  const editing = computed(() => store.viewMode.value === "edit");
  const drafts = computed(() => draftEntries(store));
  const hasDrafts = computed(() => drafts.value.length > 0);
  const status = computed(() => store.saveState.value.status);
  const blocked = computed(() => status.value === "failed" || status.value === "conflict");
  const unsaved = computed<ChangeSet | null>(() => (local ? pendingChanges(store) : store.changes.value));
  const count = computed(() => {
    const changes = unsaved.value;
    return changes ? countChanges(changes) : 0;
  });

  const stateText = computed(() => {
    if (local) {
      switch (status.value) {
        case "conflict":
        case "failed":
          return "保存できません";
        case "saving":
          return "保存中…";
        case "pending":
          return "保存待ち";
        default:
          return hasDrafts.value ? "下書きあり" : "ローカル保存済み";
      }
    }
    return count.value ? "変更 " + count.value + " 件" : hasDrafts.value ? "下書きあり" : "このタブのみ";
  });
  const stateTitle = computed(() => {
    if (local) return store.saveState.value.message ?? store.activeFile.value;
    return count.value ? "変更内容を確認して AI に渡す" : "公開版ではファイルに直接保存されません";
  });
  const attention = computed(() => (local ? status.value !== "saved" && status.value !== "idle" : count.value > 0) || hasDrafts.value);
  const stateHidden = computed(() => !editing.value && !attention.value);
  const stateDisabled = computed(() => !attention.value);
  const stateClass = computed(
    () =>
      "zwp-save-state" +
      (attention.value ? " zwp-save-state--pending" : "") +
      (blocked.value ? " zwp-save-state--error" : "") +
      (status.value === "saving" ? " zwp-save-state--saving" : ""),
  );

  const openReview = () => {
    reviewFeedback.value = "";
    reviewRef.current?.showModal();
  };

  // ── Review dialog ──────────────────────────────────────────────
  const reviewFeedback = signal("");
  const working = signal(false);
  let entryRevision = 0;
  const entryList = computed(() => {
    const changes = unsaved.value;
    const entries: ReviewEntry[] = changes
      ? reviewEntries(changes, store.index.value, store.collections.value, store.project.value.settings)
      : [];
    return [{ rev: ++entryRevision, entries }];
  });
  const draftList = computed(() => [{ rev: ++entryRevision, drafts: drafts.value }]);
  const noChanges = computed(() => count.value === 0);
  const reviewHelp = computed(() => {
    const message = store.saveState.value.message;
    if (local) {
      if (status.value === "conflict")
        return "ファイルが更新されました。このタブの変更はまだ書き込まれていません。JSON を保存するか指示をコピーしてから、ディスクの内容を再読み込みしてください。";
      if (status.value === "failed")
        return (message ?? "保存に失敗しました。") + " 入力はこのタブに残っています。JSON を保存してから、最新データと照合してください。";
      return count.value ? "ローカルファイルに保存中です。" : "すべての変更をローカルファイルに保存しました。";
    }
    return count.value
      ? "変更はこのタブにのみ残っています。コピーした指示と JSON を AI に渡すと、元のプロジェクトに反映できます。"
      : "確定した変更はありません。";
  });
  const retryHidden = computed(() => !local || status.value !== "failed");
  const reloadHidden = computed(() => !local || status.value !== "conflict");

  const copyInstructions = async () => {
    const changes = unsaved.value;
    if (!changes) return;
    reviewFeedback.value = (await copyText(changeSetInstructions(changes), reviewRef.current))
      ? "変更前後のJSONとAI用の指示をコピーしました。"
      : COPY_FAILED;
  };
  const saveUpdated = () => {
    downloadJson(serializeProject(store.project.value), projectFileName(store.project.value.name));
    reviewFeedback.value = "JSON を保存しました。";
  };
  const retry = async () => {
    working.value = true;
    reviewFeedback.value = "";
    await localController(store)?.retry(store.activeFile.value);
    working.value = false;
    if (!blocked.value) reviewFeedback.value = "保存しました。";
  };
  const reload = async () => {
    if (!globalThis.confirm("ディスク上の最新の内容を読み込みます。このタブでまだ保存されていない変更は破棄されます。続けますか？")) return;
    working.value = true;
    const result = await localController(store)!.reload(store.activeFile.value);
    working.value = false;
    reviewFeedback.value = result.ok ? "最新の内容を読み込みました。" : result.message;
  };
  const openDraft = (id: string) => {
    reviewRef.current?.close();
    store.viewMode.value = "edit";
    if (id === "") return openProjectNoteEditor(store);
    store.select(id);
    store.rightOpen.value = true;
  };

  // ── Data dialog ────────────────────────────────────────────────
  const sourceRef: { current: HTMLTextAreaElement | null } = { current: null };
  const fileRef: { current: HTMLInputElement | null } = { current: null };
  const dataFeedback = signal("");
  const dataError = signal(false);
  const canImport = signal(false);
  const readOnlyHidden = computed(() => !canImport.value);
  const dataChangesHidden = computed(() => local || count.value === 0);
  const dataChangesLabel = computed(() => "AIに渡す変更をコピー（" + count.value + "件）");
  const dataHelp = computed(() => {
    if (local)
      return canImport.value
        ? "ローカルプロジェクトの現在の内容です。JSON を貼り付けるか読み込んでマップに反映すると、" +
            store.activeFile.value +
            " を置き換えます。"
        : "ローカルプロジェクトの現在の内容です。";
    return canImport.value
      ? "編集した内容はこのタブにのみ残ります。変更を AI に渡すか、JSON を保存してください。"
      : "現在のサイトマップです。JSON のコピーとダウンロードができます。";
  });
  const closeLabel = computed(() => (canImport.value ? "キャンセル" : "閉じる"));
  const feedbackClass = computed(() => "zwp-data__feedback" + (dataError.value ? " zwp-data__feedback--error" : ""));

  const setFeedback = (text: string, error = false) => {
    dataFeedback.value = text;
    dataError.value = error;
  };
  const parseSource = (): PlannerProject | null => {
    const text = sourceRef.current?.value ?? "";
    try {
      const input = JSON.parse(text) as { version?: unknown };
      const project = parseProject(text);
      const { pageCount } = validateProject(project);
      setFeedback((input?.version === 1 ? "旧形式から変換 · " : "") + pageCount + " ページの形式を確認しました。");
      return project;
    } catch (error) {
      setFeedback((error as Error).message, true);
      return null;
    }
  };
  const openData = () => {
    const area = sourceRef.current;
    if (!area) return;
    canImport.value = store.canEdit.value;
    area.readOnly = !canImport.value;
    area.value = serializeProject(store.project.value).trimEnd();
    parseSource();
    dataRef.current?.showModal();
    area.scrollTop = 0;
  };
  scope.onActivate(() =>
    commandState(store).register(() => {
      const commands: Command[] = [
        { id: "open.data", name: "データ（JSON）", icon: "code", keywords: "data json export import sitemap 読み込み", run: openData },
      ];
      // The dialog also explains a failed local save, so it is available whenever its header button is.
      if (attention.value || (!local && store.config.allowEdit))
        commands.push({
          id: "open.changes",
          name: "変更の一覧",
          icon: "history",
          keywords: "changes review diff ai copy save 変更内容",
          disabledReason: attention.value ? undefined : "変更はまだありません",
          run: openReview,
        });
      return commands;
    }),
  );
  const copyJson = async () => {
    setFeedback((await copyText(sourceRef.current?.value ?? "", dataRef.current)) ? "JSONをコピーしました。" : COPY_FAILED);
  };
  const saveJson = () => {
    const project = parseSource();
    if (!project) return;
    downloadJson(serializeProject(project), projectFileName(project.name));
  };
  const copyPrompt = async () => {
    setFeedback(
      (await copyText(projectInstructions(store.project.value), dataRef.current)) ? "生成用の指示をコピーしました。" : COPY_FAILED,
    );
  };
  const copyDataChanges = async () => {
    const changes = unsaved.value;
    if (!changes) return;
    setFeedback(
      (await copyText(changeSetInstructions(changes), dataRef.current)) ? "変更前後のJSONとAI用の指示をコピーしました。" : COPY_FAILED,
    );
  };
  const loadFile = async (event: Event & { currentTarget: HTMLInputElement }) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (file && sourceRef.current) {
      sourceRef.current.value = await file.text();
      parseSource();
    }
    input.value = "";
  };
  const apply = async () => {
    if (!store.canEdit.value || !canImport.value) return;
    const project = parseSource();
    if (!project) return;
    const file = store.activeFile.value;
    if (local) {
      const controller = localController(store);
      if (!controller) return setFeedback("ローカルファイルへの書き込みが許可されていません。", true);
      if (!globalThis.confirm(file + " をこの JSON で置き換えますか？")) return;
      setFeedback("書き込み中…");
      const result = await controller.importProject(file, project);
      if (!result.ok) return setFeedback(result.message, true);
      dataRef.current?.close();
      return;
    }
    const record = store.record.value;
    let sameStructure = true;
    try {
      createChangeSet(record.baseline, project);
    } catch {
      sameStructure = false;
    }
    if (sameStructure) store.replaceProject(file, project);
    else {
      const dirty = count.value > 0 || drafts.value.length > 0;
      if (
        dirty &&
        !globalThis.confirm("ページ構成が読み込み時と異なります。変更一覧はこの JSON を基準に作り直されます。マップに反映しますか？")
      )
        return;
      rebaseProject(store, file, project);
    }
    dataRef.current?.close();
  };

  return (
    <>
      <button
        type="button"
        class={stateClass}
        hidden={stateHidden}
        disabled={stateDisabled}
        data-zwp-tip={stateTitle}
        on:click={openReview}
      >
        <span aria-live="polite">{stateText}</span>
      </button>
      {props.between}
      <button
        type="button"
        class="zwp-outlined zwp-data-button"
        aria-label="データ"
        data-zwp-tip="サイトマップのJSONデータを開く"
        on:click={openData}
      >
        <Glyph store={store} name="code" />
        <span class="zwp-data-button__label">データ</span>
      </button>

      <dialog ref={reviewRef} class="zwp-dialog zwp-review" aria-labelledby="zwp-review-title">
        <div class="zwp-dialog__body">
          <div class="zwp-dialog__head">
            <h2 id="zwp-review-title">変更内容</h2>
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="閉じる"
              data-zwp-tip="閉じる"
              data-zwp-tip-keys={SHORTCUTS.close}
              on:click={() => reviewRef.current?.close()}
            >
              <Glyph store={store} name="close" />
            </button>
          </div>
          <p class="zwp-review__help">{reviewHelp}</p>
          <For each={entryList} by={(item) => item.rev}>
            {(item) => {
              const { entries } = item.value;
              if (!entries.length) return null;
              return (
                <ul class="zwp-review__list" aria-label="確定した変更">
                  {entries.map((entry) => (
                    <li class="zwp-review__item">
                      <div class="zwp-review__title">
                        <strong>{entry.title}</strong>
                        <span class="zwp-review__path">{entry.path}</span>
                      </div>
                      <dl class="zwp-review__diff">
                        {entry.fields.map((field) => [
                          <dt>{field.label}</dt>,
                          <dd>
                            <span class="zwp-review__before">{field.before}</span>
                            <span class="zwp-review__arrow" aria-label="から">
                              →
                            </span>
                            <span class="zwp-review__after">{field.after}</span>
                          </dd>,
                        ])}
                      </dl>
                    </li>
                  ))}
                </ul>
              );
            }}
          </For>
          <For each={draftList} by={(item) => item.rev}>
            {(item) => {
              const list = item.value.drafts;
              if (!list.length) return null;
              return (
                <section class="zwp-review__drafts" aria-labelledby="zwp-review-drafts">
                  <h3 id="zwp-review-drafts">未確定の下書き</h3>
                  <p class="zwp-review__note">確定していないノートは変更内容・JSON・指示に含まれません。</p>
                  <ul class="zwp-review__list">
                    {list.map((draft) => (
                      <li class="zwp-review__item">
                        <div class="zwp-review__title">
                          <strong>{draft.title}</strong>
                          <span class="zwp-review__path">{draft.path}</span>
                        </div>
                        <span class="zwp-review__fields">ノートの下書き · {draft.length} 文字</span>
                        <button type="button" class="zwp-review__open" on:click={() => openDraft(draft.id)}>
                          下書きを開く
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            }}
          </For>
          <div class="zwp-dialog__feedback" role="status">
            {reviewFeedback}
          </div>
          <div class="zwp-tabbar">
            <div class="zwp-tabbar__group">
              <button type="button" hidden={retryHidden} disabled={working} on:click={retry}>
                保存を再試行
              </button>
              <button type="button" hidden={reloadHidden} disabled={working} on:click={reload}>
                ディスクから再読み込み
              </button>
              <button type="button" class="zwp-outlined" hidden={noChanges} on:click={saveUpdated}>
                JSON を保存
              </button>
            </div>
            <div class="zwp-tabbar__group zwp-tabbar__group--end">
              <button type="button" class="zwp-primary" hidden={noChanges} on:click={copyInstructions}>
                <Glyph store={store} name="copy" />
                AI に渡す変更をコピー
              </button>
            </div>
          </div>
        </div>
      </dialog>

      <dialog ref={dataRef} class="zwp-dialog zwp-data" aria-labelledby="zwp-data-title">
        <div class="zwp-dialog__body">
          <div class="zwp-dialog__head">
            <h2 id="zwp-data-title">サイトマップデータ</h2>
            <button
              type="button"
              class="zwp-icon-button"
              aria-label="閉じる"
              data-zwp-tip="閉じる"
              data-zwp-tip-keys={SHORTCUTS.close}
              on:click={() => dataRef.current?.close()}
            >
              <Glyph store={store} name="close" />
            </button>
          </div>
          <p class="zwp-dialog__help">{dataHelp}</p>
          <div class="zwp-tabbar">
            <div class="zwp-tabbar__group">
              <button type="button" class="zwp-outlined" hidden={dataChangesHidden} on:click={copyDataChanges}>
                <Glyph store={store} name="copy" />
                <span>{dataChangesLabel}</span>
              </button>
              <button type="button" class="zwp-outlined" hidden={readOnlyHidden} on:click={copyPrompt}>
                <Glyph store={store} name="copy" />
                生成用の指示をコピー
              </button>
            </div>
            <div class="zwp-tabbar__group zwp-tabbar__group--end">
              <button type="button" hidden={readOnlyHidden} on:click={() => fileRef.current?.click()}>
                読み込み
              </button>
              <button type="button" on:click={saveJson}>
                JSONを保存
              </button>
            </div>
          </div>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden on:change={loadFile} />
          <textarea
            ref={sourceRef}
            class="zwp-data__source"
            aria-label="サイトマップJSON"
            spellcheck={false}
            on:input={() => {
              parseSource();
            }}
          />
          <div class={feedbackClass} role="status">
            {dataFeedback}
          </div>
          <div class="zwp-tabbar">
            <div class="zwp-tabbar__group">
              <button type="button" on:click={copyJson}>
                <Glyph store={store} name="copy" />
                JSONをコピー
              </button>
            </div>
            <div class="zwp-tabbar__group zwp-tabbar__group--end">
              <button type="button" on:click={() => dataRef.current?.close()}>
                {closeLabel}
              </button>
              <button type="button" class="zwp-primary" hidden={readOnlyHidden} on:click={apply}>
                マップに反映
              </button>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
