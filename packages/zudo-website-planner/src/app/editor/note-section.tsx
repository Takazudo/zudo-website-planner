import { computed, flush, getScope, Show, signal, type Child, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import { renderMarkdown } from "../markdown/render.js";
import { draftKey, type CommitResult, type PlannerStore, type SaveState } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { editorPreferences } from "./preferences.js";
import { createMarkdownEditor, type MarkdownEditor } from "./zudo-editor.js";
import { SHORTCUTS } from "../ui/shortcuts.js";

/** The Markdown note a section shows and edits: a page's or the project's. */
export interface NoteTarget {
  /** Second part of the draft key: the page id, or an empty string for the project. */
  id: string;
  /** Accessible name of the text field. */
  editorLabel: string;
  read(): string | undefined;
  /** Confirms the text; null removes the note. */
  commit(body: string | null, options: { immediate?: boolean; flush?: boolean }): CommitResult;
}

export function pageNote(store: PlannerStore, id: string): NoteTarget {
  return {
    id,
    editorLabel: "Markdownノート",
    read: () => store.index.value.get(id)?.node.body,
    commit: (body, options) => store.commitPage({ id, body }, options),
  };
}

export function projectNote(store: PlannerStore): NoteTarget {
  return {
    id: "",
    editorLabel: "Markdownプロジェクトノート",
    read: () => store.project.value.body,
    commit: (body, options) => store.commitProjectNote(body, options),
  };
}

/**
 * One place that shows a note, with at most one open editor. Places that can be on
 * screen together need separate areas, because each closes an editor that is not its own.
 */
export interface NoteArea {
  /** draftKey of the note whose editor is open, if any. Survives remounts of the section. */
  editing: Signal<string | null>;
  /** Body each open editing session started from, for キャンセル. */
  origins: Map<string, string | undefined>;
}

export const createNoteArea = (): NoteArea => ({ editing: signal<string | null>(null), origins: new Map() });

const pageAreas = new WeakMap<PlannerStore, NoteArea>();

/** The page notes' area, shared by every placement of the details panel. */
export function pageNoteArea(store: PlannerStore): NoteArea {
  let area = pageAreas.get(store);
  if (!area) pageAreas.set(store, (area = createNoteArea()));
  return area;
}

export function openNoteEditor(store: PlannerStore, area: NoteArea, target: NoteTarget): void {
  if (!store.canEdit.value) return;
  const key = draftKey(store.activeFile.value, target.id);
  area.origins.set(key, target.read());
  area.editing.value = key;
}

export function closeNoteEditor(area: NoteArea): void {
  if (area.editing.value === null) return;
  area.origins.delete(area.editing.value);
  area.editing.value = null;
}

/** Sets or clears a draft by its key, which names the project file as well. */
function writeDraft(store: PlannerStore, key: string, text: string | null) {
  if (text === null ? !store.drafts.value.has(key) : store.drafts.value.get(key) === text) return;
  const next = new Map(store.drafts.value);
  if (text === null) next.delete(key);
  else next.set(key, text);
  store.drafts.value = next;
}

const DISCARD_MESSAGE = "編集中のノートを破棄しますか？";

/**
 * A note section: the rendered Markdown note, and in edit
 * mode a zudo-editor with 完了 and キャンセル. Local mode autosaves after the
 * personal idle delay; published mode keeps unconfirmed text as a draft.
 */
export function NoteSection(props: {
  store: PlannerStore;
  target: ReadonlySignal<NoteTarget>;
  area: NoteArea;
  /** Accessible name of the section. */
  label: string;
  heading: Child;
  /** One level below the heading that the section belongs to. */
  headingLevel: 2 | 3;
  /** Shown under the empty message while the note can be edited. */
  hint?: string;
}) {
  const { store, target, area, hint } = props;
  const Heading = `h${props.headingLevel}` as const;
  const scope = getScope();
  const key = computed(() => draftKey(store.activeFile.value, target.value.id));
  const body = computed(() => target.value.read() ?? "");
  const html = computed(() => renderMarkdown(body.value));
  const empty = computed(() => body.value.trim() === "");
  const editing = computed(() => store.canEdit.value && area.editing.value === key.value);
  const hasDraft = computed(() => store.drafts.value.has(key.value));
  const showDraftBadge = computed(() => store.environment === "published" && hasDraft.value);
  const showEditButton = computed(() => store.canEdit.value && !editing.value);
  const editLabel = computed(() => (hasDraft.value ? "下書きを再開" : "編集"));

  const showHint = computed(() => hint !== undefined && store.canEdit.value);

  // Changing the page or leaving edit mode closes the editor; drafts stay in the store.
  scope.effect(() => {
    const current = key.value;
    const open = area.editing.value;
    if (open !== null && (open !== current || !store.canEdit.value)) closeNoteEditor(area);
  });

  return (
    <section class="zwp-note" aria-label={props.label}>
      <div class="zwp-note__head">
        <Heading class="zwp-note__title">{props.heading}</Heading>
        <Show when={showDraftBadge}>{() => <span class="zwp-note__badge">未確定の下書き</span>}</Show>
        <div class="zwp-spacer" />
        <Show when={showEditButton}>
          {() => (
            <button type="button" class="zwp-note__quiet" on:click={() => openNoteEditor(store, area, target.value)}>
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
            {() => (
              <>
                <p class="zwp-note__empty">ノートはまだありません</p>
                <Show when={showHint}>{() => <p class="zwp-note__hint">{hint}</p>}</Show>
              </>
            )}
          </Show>
        )}
      >
        {() => <NoteEditor store={store} target={target.value} area={area} />}
      </Show>
    </section>
  );
}

function NoteEditor(props: { store: PlannerStore; target: NoteTarget; area: NoteArea }) {
  const { store, target, area } = props;
  const scope = getScope();
  const prefs = editorPreferences(store);
  const file = store.activeFile.value;
  const key = draftKey(file, target.id);
  const local = store.environment === "local";
  const origin = area.origins.has(key) ? area.origins.get(key) : target.read();
  area.origins.set(key, origin);
  const initial = store.drafts.value.get(key) ?? target.read() ?? "";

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

  const confirmedBody = () => target.read();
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

  /** Confirms text as the note. Empty text removes the note. */
  const commit = (text: string, immediate: boolean, flush = false): boolean => {
    if (!sameProject()) return false;
    const next = text.trim() === "" ? null : text;
    if ((confirmedBody() ?? null) !== next) {
      const result = target.commit(next, { immediate, flush });
      if (!result.ok) {
        error.value = result.message;
        return false;
      }
    }
    error.value = "";
    if (textNow() === text) writeDraft(store, key, null);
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
    writeDraft(store, key, text === (confirmedBody() ?? "") ? null : text);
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
    writeDraft(store, key, null);
    if (local && (confirmedBody() ?? null) !== (origin ?? null)) {
      const result = target.commit(origin ?? null, { immediate: true });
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
    // Vim uses Escape to leave insert mode. A browser would also close the dialog around the editor.
    if (prefs.current.value.vim && host.current?.contains(event.target as Node)) return event.preventDefault();
    event.preventDefault();
    event.stopPropagation();
    cancelWithConfirm();
  };

  scope.onActivate(() => {
    createMarkdownEditor(
      {
        parent: host.current!,
        status: status.current!,
        label: target.editorLabel,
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
      <div
        class="zwp-note__editor"
        ref={host}
        hidden={editorHidden}
        // A closing dialog gives the focus back without a text selection, and Chrome drops keys typed before there is one.
        on:focusin={(event) => {
          if ((event.target as HTMLElement).isContentEditable) handle?.editor.focus();
        }}
      />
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
        <button
          type="button"
          class="zwp-note__done"
          data-zwp-tip="確定して編集を終える"
          data-zwp-tip-keys={SHORTCUTS.finishNote}
          on:click={finish}
        >
          完了
        </button>
      </div>
    </div>
  );
}
