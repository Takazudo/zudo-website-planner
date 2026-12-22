import { batch, computed, signal, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import { initialViewMode, type AppConfig, type ViewMode } from "../../config/index.js";
import {
  applyProjectPatch,
  applySettingsChange,
  countChanges,
  createChangeSet,
  hasSelectable,
  indexCollections,
  indexTree,
  type ChangeSet,
  type FlatCollection,
  type FlatNode,
  type PagePatchInput,
  type PlannerProject,
  type ProjectPatch,
  type ProjectSettings,
  type SettingsChangeOptions,
} from "../../model/index.js";
import type { BootProject, IconCatalog, PlannerEnvironment } from "../boot.js";
import { treeState } from "../tree/tree-state.js";
import { readStored, writeStored } from "./storage.js";

/** One loaded project: the immutable baseline it was loaded with and the working copy. */
export interface ProjectRecord {
  file: string;
  baseline: PlannerProject;
  current: PlannerProject;
  /** Server revision (ETag) of the file on disk. Local mode only. */
  rev?: string;
  /** A new identity for every imported working copy that kept its baseline, so session undo steps end with it. */
  imported?: symbol;
}

export type SaveStatus = "idle" | "pending" | "saving" | "saved" | "failed" | "conflict";
export interface SaveState {
  status: SaveStatus;
  message?: string;
}

export type Theme = "light" | "dark";
/** The user's choice; "system" follows the device's prefers-color-scheme. */
export type ThemePreference = Theme | "system";

/** Details panel placement. Only docked modes reserve layout space. */
export type DockMode = "right" | "bottom" | "float" | "minimized";

/** Commit result: a rejected edit leaves the previous valid project in place. */
export type CommitResult = { ok: true } | { ok: false; message: string };

/**
 * Writes confirmed edits somewhere. Local mode sends them to the ZFB dev API;
 * published mode keeps them in the tab, so its adapter does nothing.
 */
export interface PersistenceAdapter {
  /** Called after every accepted edit with the affected page patches, settings and/or project note. */
  enqueue(file: string, change: ProjectPatch, options?: { immediate?: boolean }): void;
  /** Sends pending work now (explicit 完了 or leaving). */
  flush(): Promise<void>;
  /** True while edits have not reached their destination. */
  readonly busy: ReadonlySignal<boolean>;
}

export const NULL_PERSISTENCE: PersistenceAdapter = {
  enqueue() {},
  async flush() {},
  busy: computed(() => false),
};

export interface PlannerStore {
  environment: PlannerEnvironment;
  config: AppConfig;
  icons: IconCatalog;
  uiIcons: Record<string, string>;
  /** Local API session token (local mode with allowEdit only). */
  session: Signal<string | null>;

  projects: Signal<ProjectRecord[]>;
  activeFile: Signal<string>;
  record: ReadonlySignal<ProjectRecord>;
  project: ReadonlySignal<PlannerProject>;
  /** Every page, including pages inside collections. */
  index: ReadonlySignal<Map<string, FlatNode>>;
  /** Collection nodes by id. */
  collections: ReadonlySignal<Map<string, FlatCollection>>;

  /** The primary selection, a page id or a collection id. It drives details, tree reveal and the stored selection. */
  selectedId: Signal<string>;
  /** Every selected id, always including selectedId. Holds more than one only in edit mode. */
  selection: ReadonlySignal<ReadonlySet<string>>;
  viewMode: Signal<ViewMode>;
  /** True when content editing controls may be shown and used. */
  canEdit: ReadonlySignal<boolean>;
  themePreference: Signal<ThemePreference>;
  /** The device's current color scheme, kept in sync by the shell. */
  systemTheme: Signal<Theme>;
  /** The effective appearance: the preference resolved against the device. */
  theme: ReadonlySignal<Theme>;

  leftOpen: Signal<boolean>;
  /** Details panel visibility. */
  rightOpen: Signal<boolean>;
  dock: Signal<DockMode>;
  query: Signal<string>;

  saveState: Signal<SaveState>;
  /** Counts wholesale project replacements from disk or import; open editors started before one must not write. */
  rebases: Signal<number>;
  /** Unconfirmed Markdown drafts keyed by "file\u0000pageId". The project note uses an empty page id. */
  drafts: Signal<ReadonlyMap<string, string>>;
  /** Published change set for the active project, against its immutable baseline. */
  changes: ReadonlySignal<ChangeSet>;
  changeCount: ReadonlySignal<number>;

  persistence: PersistenceAdapter;
  setPersistence(adapter: PersistenceAdapter): void;

  select(id: string): void;
  /** Selects several nodes. The primary stays when it is one of them, unless another is given. */
  selectMany(ids: Iterable<string>, primary?: string): void;
  switchProject(file: string): void;
  /** flush lets an editor that is closing because the mode changed save text it already accepted. */
  commitPage(patch: PagePatchInput, options?: { immediate?: boolean; flush?: boolean }): CommitResult;
  /** Replaces the project note; null removes it. flush works as in commitPage. */
  commitProjectNote(body: string | null, options?: { immediate?: boolean; flush?: boolean }): CommitResult;
  /** Commits many page and collection changes, and optionally the settings, as one validated change and one write. */
  commitPatch(patch: ProjectPatch, options?: { immediate?: boolean }): CommitResult;
  commitSettings(settings: ProjectSettings, options?: SettingsChangeOptions): CommitResult;
  /** Replaces a project's working copy, for example after a JSON import. Keeps the baseline. */
  replaceProject(file: string, project: PlannerProject, rev?: string): void;
  setDraft(pageId: string, text: string | null): void;
  draftFor(pageId: string): string | undefined;
  hasUnsavedWork(): boolean;
}

export const draftKey = (file: string, pageId: string) => file + "\u0000" + pageId;

export interface StoreInit {
  environment: PlannerEnvironment;
  config: AppConfig;
  icons: IconCatalog;
  uiIcons: Record<string, string>;
  projects: BootProject[];
  revisions?: Record<string, string>;
  session?: string | null;
}

const THEME_KEY = "theme";
const SELECTION_KEY = "selection";

function storedThemePreference(): ThemePreference {
  const stored = readStored(THEME_KEY);
  return stored === "light" || stored === "dark" ? stored : "system";
}

export function deviceTheme(): Theme {
  return globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function createPlannerStore(init: StoreInit): PlannerStore {
  if (!init.projects.length) throw new Error("プロジェクトがありません。");
  const projects = signal<ProjectRecord[]>(
    init.projects.map(({ file, project }) => ({
      file,
      baseline: Object.freeze(structuredClone(project)) as PlannerProject,
      current: project,
      rev: init.revisions?.[file],
    })),
  );
  const storedSelection = readStored(SELECTION_KEY) as { file?: string; id?: string } | undefined;
  const firstFile = init.projects.some((p) => p.file === storedSelection?.file) ? storedSelection!.file! : init.projects[0].file;
  const activeFile = signal(firstFile);
  const record = computed(() => projects.value.find((p) => p.file === activeFile.value) ?? projects.value[0]);
  const project = computed(() => record.value.current);
  const index = computed(() => indexTree(project.value.root));
  const collections = computed(() => indexCollections(project.value.root));
  const initialProject = projects.value.find((p) => p.file === firstFile)!.current;
  const selectedId = signal(
    storedSelection?.file === firstFile && storedSelection.id && hasSelectable(initialProject.root, storedSelection.id)
      ? storedSelection.id
      : initialProject.root.id,
  );
  const viewMode = signal<ViewMode>(initialViewMode(init.config, init.environment));
  const canEdit = computed(() => init.config.allowEdit && viewMode.value === "edit");
  const many = signal<{ file: string; primary: string; ids: readonly string[] } | null>(null);
  const selection = computed<ReadonlySet<string>>(() => {
    const id = selectedId.value;
    const group = many.value;
    // Anything that moves the primary by itself (a project switch, a reload from disk) ends the group.
    if (!group || !canEdit.value || group.file !== activeFile.value || group.primary !== id) return new Set([id]);
    return new Set(group.ids.filter((other) => index.value.has(other) || collections.value.has(other)));
  });
  const themePreference = signal<ThemePreference>(storedThemePreference());
  const systemTheme = signal<Theme>(deviceTheme());
  const theme = computed<Theme>(() => (themePreference.value === "system" ? systemTheme.value : themePreference.value));
  const drafts = signal<ReadonlyMap<string, string>>(new Map());
  const rebases = signal(0);
  const changes = computed(() => createChangeSet(record.value.baseline, record.value.current));
  const changeCount = computed(() => countChanges(changes.value));
  let persistence: PersistenceAdapter = NULL_PERSISTENCE;

  const choose = (id: string, ids: readonly string[] | null, follow = true) => {
    batch(() => {
      // In the same step as the selection, so the map never shows a new selection in the old branch.
      if (follow && id !== selectedId.value) treeState(store).follow(id);
      selectedId.value = id;
      many.value = ids && ids.length > 1 ? { file: activeFile.value, primary: id, ids } : null;
    });
    writeStored(SELECTION_KEY, { file: activeFile.value, id });
  };
  const READ_ONLY: CommitResult = { ok: false, message: "閲覧モードでは編集できません。" };
  const commit = (patch: ProjectPatch, options?: { immediate?: boolean }): CommitResult => {
    const file = activeFile.value;
    try {
      const next = applyProjectPatch(record.value.current, patch);
      updateRecord(file, (r) => ({ ...r, current: next }));
      persistence.enqueue(file, patch, options);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: (error as Error).message };
    }
  };

  const updateRecord = (file: string, update: (record: ProjectRecord) => ProjectRecord) => {
    projects.value = projects.value.map((r) => (r.file === file ? update(r) : r));
  };

  const store: PlannerStore = {
    environment: init.environment,
    config: init.config,
    icons: init.icons,
    uiIcons: init.uiIcons,
    session: signal(init.session ?? null),
    projects,
    activeFile,
    record,
    project,
    index,
    collections,
    selectedId,
    selection,
    viewMode,
    canEdit,
    themePreference,
    systemTheme,
    theme,
    leftOpen: signal(true),
    rightOpen: signal(true),
    dock: signal<DockMode>("right"),
    query: signal(""),
    saveState: signal<SaveState>({ status: "idle" }),
    drafts,
    rebases,
    changes,
    changeCount,
    get persistence() {
      return persistence;
    },
    setPersistence(adapter) {
      persistence = adapter;
    },
    select(id) {
      if (!index.value.has(id) && !collections.value.has(id)) return;
      choose(id, null);
    },
    selectMany(ids, primary) {
      const known = [...new Set(ids)].filter((id) => index.value.has(id) || collections.value.has(id));
      if (!known.length) return;
      const kept = primary ?? selectedId.value;
      // Taking nodes out of the selection chooses nothing new, so it does not widen a narrowed view.
      const adds = known.some((id) => !selection.value.has(id));
      choose(known.includes(kept) ? kept : known[0], known, adds);
    },
    switchProject(file) {
      const next = projects.value.find((p) => p.file === file);
      if (!next || file === activeFile.value) return;
      batch(() => {
        activeFile.value = file;
        many.value = null;
        selectedId.value = next.current.root.id;
        store.query.value = "";
      });
      writeStored(SELECTION_KEY, { file, id: next.current.root.id });
    },
    commitPage(patch, { flush = false, ...options } = {}) {
      if (!init.config.allowEdit || (!canEdit.value && !flush)) return READ_ONLY;
      return commit({ pages: [patch] }, options);
    },
    commitProjectNote(body, { flush = false, ...options } = {}) {
      if (!init.config.allowEdit || (!canEdit.value && !flush)) return READ_ONLY;
      return commit({ body }, options);
    },
    commitPatch(patch, options) {
      return canEdit.value ? commit(patch, options) : READ_ONLY;
    },
    commitSettings(settings, options) {
      if (!canEdit.value) return READ_ONLY;
      const file = activeFile.value;
      try {
        const before = record.value.current;
        const next = applySettingsChange(before, settings, options);
        updateRecord(file, (r) => ({ ...r, current: next }));
        const rewritesPages = Object.keys(options?.renames ?? {}).length > 0 || (options?.removeKeys?.length ?? 0) > 0;
        // Renames and removals rewrite page props, so those pages travel with the settings in one write.
        const old = indexTree(before.root);
        const pages: PagePatchInput[] = rewritesPages
          ? [...indexTree(next.root).values()]
              .filter(({ node }) => JSON.stringify(node.props) !== JSON.stringify(old.get(node.id)?.node.props))
              .map(({ node }) => ({ id: node.id, props: node.props ?? null }))
          : [];
        persistence.enqueue(file, { settings, pages }, { immediate: true });
        return { ok: true };
      } catch (error) {
        return { ok: false, message: (error as Error).message };
      }
    },
    replaceProject(file, next, rev) {
      batch(() => {
        updateRecord(file, (r) => ({ ...r, current: next, rev: rev ?? r.rev, imported: next === r.current ? r.imported : Symbol() }));
        if (file !== activeFile.value || hasSelectable(next.root, selectedId.value)) return;
        selectedId.value = next.root.id;
        treeState(store).follow(next.root.id);
      });
    },
    setDraft(pageId, text) {
      const key = draftKey(activeFile.value, pageId);
      const map = new Map(drafts.value);
      if (text === null) map.delete(key);
      else map.set(key, text);
      drafts.value = map;
    },
    draftFor(pageId) {
      return drafts.value.get(draftKey(activeFile.value, pageId));
    },
    hasUnsavedWork() {
      if (drafts.value.size > 0 || persistence.busy.value) return true;
      if (store.environment === "published") return projects.value.some((r) => countChanges(createChangeSet(r.baseline, r.current)) > 0);
      return store.saveState.value.status === "failed" || store.saveState.value.status === "conflict";
    },
  };
  return store;
}

export function persistThemePreference(preference: ThemePreference): void {
  writeStored(THEME_KEY, preference);
}
