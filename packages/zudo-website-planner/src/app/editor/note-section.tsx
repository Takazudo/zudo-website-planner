import { computed, flush, getScope, Show, signal, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import { renderMarkdown } from "../markdown/render.js";
import { draftKey, type PlannerStore, type SaveState } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { editorPreferences } from "./preferences.js";
import { createMarkdownEditor, type MarkdownEditor } from "./zudo-editor.js";

interface NoteArea {
  /** draftKey of the page whose note editor is open, if any. Survives remounts of the details panel. */
  editing: Signal<string | null>;
  /** Body each open editing session started from, for キャンセル. */
  origins: Map<string, string | undefined>;
}

const areas = new WeakMap<PlannerStore, NoteArea>();

function noteArea(store: PlannerStore): NoteArea {
  let area = areas.get(store);
  if (!area) {
    area = { editing: signal<string | null>(null), origins: new Map() };
    areas.set(store, area);
  }
  return area;
}

/** Sets or clears the draft of a page in a specific project file. */
function writeDraft(store: PlannerStore, file: string, pageId: string, text: string | null) {
  const key = draftKey(file, pageId);
  if (text === null ? !store.drafts.value.has(key) : store.drafts.value.get(key) === text) return;
  const next = new Map(store.drafts.value);
  if (text === null) next.delete(key);
  else next.set(key, text);
  store.drafts.value = next;
}

const DISCARD_MESSAGE = "編集中のノートを破棄しますか？";

/**
 * The details panel's ノート section: the rendered Markdown note, and in edit
 * mode a zudo-editor with 完了 and キャンセル. Local mode autosaves after the
 * personal idle delay; published mode keeps unconfirmed text as a draft.
 */
export function NoteSection(props: { store: PlannerStore; pageId: ReadonlySignal<string> }) {
  const { store, pageId } = props;
  const scope = getScope();
  const area = noteArea(store);
  const key = computed(() => draftKey(store.activeFile.value, pageId.value));
  const body = computed(() => store.index.value.get(pageId.value)?.node.body ?? "");
  const html = computed(() => renderMarkdown(body.value));
  const empty = computed(() => body.value.trim() === "");
  const editing = computed(() => store.canEdit.value && area.editing.value === key.value);
  const hasDraft = computed(() => store.drafts.value.has(key.value));
  const showDraftBadge = computed(() => store.environment === "published" && hasDraft.value);
  const showEditButton = computed(() => store.canEdit.value && !editing.value);
  const editLabel = computed(() => (hasDraft.value ? "下書きを再開" : "編集"));

  // Changing the page or leaving edit mode closes the editor; drafts stay in the store.
  scope.effect(() => {
    const current = key.value;
    const open = area.editing.value;
    if (open !== null && (open !== current || !store.canEdit.value)) {
      area.origins.delete(open);
      area.editing.value = null;
    }
  });

  const startEditing = () => {
    if (!store.canEdit.value) return;
    area.origins.set(key.value, store.index.value.get(pageId.value)?.node.body);
    area.editing.value = key.value;
  };

  return (
    <section class="zwp-note" aria-label="ノート">
      <div class="zwp-note__head">
        <h3 class="zwp-note__title">ノート</h3>
        <Show when={showDraftBadge}>{() => <span class="zwp-note__badge">未確定の下書き</span>}</Show>
        <div class="zwp-spacer" />
        <Show when={showEditButton}>
          {() => (
            <button type="button" class="zwp-note__quiet" on:click={startEditing}>
              <Glyph store={store} name="pen" />
              {editLabel}
            </button>
          )}
        </Show>
      </div>
      <Show
        when={editing}
        fallback={() => (
          <Show when={empty} fallback={() => <div class="zwp-markdown zwp-note__view" rawHtml={html} />}>
            {() => <p class="zwp-note__empty">ノートはまだありません</p>}
          </Show>
        )}
      >
        {() => <NoteEditor store={store} pageId={pageId.value} area={area} />}
      </Show>
    </section>
  );
}

function NoteEditor(props: { store: PlannerStore; pageId: string; area: NoteArea }) {
  const { store, pageId: id, area } = props;
  const scope = getScope();
  const prefs = editorPreferences(store);
  const file = store.activeFile.value;
  const key = draftKey(file, id);
  const local = store.environment === "local";
  const origin = area.origins.has(key) ? area.origins.get(key) : store.index.value.get(id)?.node.body;
  area.origins.set(key, origin);
  const initial = store.drafts.value.get(key) ?? store.index.value.get(id)?.node.body ?? "";

  const host: { current: HTMLDivElement | null } = { current: null };
  const status: { current: HTMLDivElement | null } = { current: null };
  const loading = signal(true);
  const error = signal("");
  const hasError = computed(() => error.value !== "");
  const previewing = signal(false);
  const previewHtml = signal("");
  const previewEmpty = computed(() => previewHtml.value === "");
  const editorHidden = computed(() => previewing.value || loading.value);
  const previewLabel = computed(() => (previewing.value ? "編集に戻る" : "プレビュー"));

  let handle: MarkdownEditor | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ownPending: SaveState | null = null;

  const confirmedBody = () => store.index.value.get(id)?.node.body;
  const textNow = () => handle?.editor.getText() ?? store.drafts.value.get(key) ?? initial;
  const epoch = store.rebases.value;
  const sameProject = () => store.activeFile.value === file && store.rebases.value === epoch;

  const releasePending = () => {
    if (ownPending && store.saveState.value === ownPending) store.saveState.value = { status: "idle" };
    ownPending = null;
  };
  const stopTimer = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  /** Confirms text as the page body. Empty text removes the body. */
  const commit = (text: string, immediate: boolean, flush = false): boolean => {
    if (!sameProject()) return false;
    const next = text.trim() === "" ? null : text;
    if ((confirmedBody() ?? null) !== next) {
      const result = store.commitPage({ id, body: next }, { immediate, flush });
      if (!result.ok) {
        error.value = result.message;
        return false;
      }
    }
    error.value = "";
    if (textNow() === text) writeDraft(store, file, id, null);
    releasePending();
    return true;
  };

  const autosave = () => {
    timer = undefined;
    // The idle delay has already elapsed here, so the adapter should write without waiting again.
    commit(textNow(), true);
  };

  const onChange = (text: string) => {
    if (!sameProject()) return;
    writeDraft(store, file, id, text === (confirmedBody() ?? "") ? null : text);
    if (!local) return;
    stopTimer();
    if (!store.drafts.value.has(key)) {
      releasePending();
      return;
    }
    if (!ownPending || store.saveState.value !== ownPending) {
      ownPending = { status: "pending" };
      store.saveState.value = ownPending;
    }
    timer = setTimeout(autosave, prefs.current.value.delay * 1000);
  };

  const close = () => {
    area.origins.delete(key);
    if (area.editing.value === key) area.editing.value = null;
  };

  // A reload from disk or an import replaced the project: drop this session without writing.
  scope.effect(() => {
    if (store.rebases.value === epoch) return;
    stopTimer();
    close();
  });

  const finish = () => {
    stopTimer();
    if (commit(textNow(), true)) close();
  };

  const cancel = () => {
    stopTimer();
    releasePending();
    if (!sameProject()) return close();
    writeDraft(store, file, id, null);
    if (local && (confirmedBody() ?? null) !== (origin ?? null)) {
      const result = store.commitPage({ id, body: origin ?? null }, { immediate: true });
      if (!result.ok) {
        error.value = result.message;
        return;
      }
    }
    close();
  };

  const dirty = () => textNow() !== (origin ?? "");
  const cancelWithConfirm = () => {
    if (dirty() && !globalThis.confirm(DISCARD_MESSAGE)) return;
    cancel();
  };

  const togglePreview = () => {
    previewing.value = !previewing.value;
    handle?.setStatusVisible(!previewing.value);
    if (previewing.value) previewHtml.value = renderMarkdown(textNow());
    else handle?.editor.focus();
  };

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
    // Vim uses Escape to leave insert mode.
    if (prefs.current.value.vim && host.current?.contains(event.target as Node)) return;
    event.preventDefault();
    event.stopPropagation();
    cancelWithConfirm();
  };

  scope.onActivate(() => {
    createMarkdownEditor(
      {
        parent: host.current!,
        status: status.current!,
        label: "Markdownノート",
        text: initial,
        documentId: key,
        prefs: prefs.current.value,
        dark: store.theme.value === "dark",
        onChange,
        onSave: () =>
          queueMicrotask(() => {
            stopTimer();
            commit(textNow(), true);
          }),
        commands: [
          {
            key: "Mod-Enter",
            priority: 100,
            run: () => {
              queueMicrotask(finish);
              return true;
            },
          },
        ],
      },
      scope.abortSignal,
    )
      .then((created) => {
        if (!created) return;
        handle = created;
        loading.value = false;
        // The editor frame is hidden until the reactive DOM update has run.
        return flush().then(() => {
          if (handle === created) created.editor.focus();
        });
      })
      .catch(() => {
        if (!scope.abortSignal.aborted) error.value = "エディターを読み込めませんでした。";
      });
  });
  scope.effect(() => {
    const dark = store.theme.value === "dark";
    handle?.setDark(dark);
  });
  scope.effect(() => {
    const current = prefs.current.value;
    handle?.applyPreferences(current);
  });
  scope.onCleanup(() => {
    // Leaving the editor (another page, read mode, panel moved) saves what autosave was waiting for.
    if (timer !== undefined) {
      stopTimer();
      // Switching to read mode closes the editor before autosave runs, so this write bypasses the mode check.
      commit(textNow(), true, true);
    }
    releasePending();
    handle?.destroy();
    handle = null;
  });

  return (
    <div class="zwp-note__form" on:keydown={onKeydown}>
      <Show when={loading}>{() => <p class="zwp-note__loading">エディターを読み込み中…</p>}</Show>
      <div class="zwp-note__editor" ref={host} hidden={editorHidden} />
      <div class="zwp-editor-status" ref={status} hidden />
      <Show when={previewing}>
        {() => (
          <Show when={previewEmpty} fallback={() => <div class="zwp-markdown zwp-note__view" rawHtml={previewHtml} />}>
            {() => <p class="zwp-note__empty">ノートはまだありません</p>}
          </Show>
        )}
      </Show>
      <Show when={hasError}>
        {() => (
          <p class="zwp-note__error" role="alert">
            {error}
          </p>
        )}
      </Show>
      <div class="zwp-note__actions">
        <button type="button" class="zwp-note__quiet" on:click={togglePreview}>
          {previewLabel}
        </button>
        <div class="zwp-spacer" />
        <button type="button" class="zwp-note__cancel" on:click={cancelWithConfirm}>
          キャンセル
        </button>
        <button type="button" class="zwp-note__done" title="完了 (Ctrl/⌘+Enter)" on:click={finish}>
          完了
        </button>
      </div>
    </div>
  );
}
