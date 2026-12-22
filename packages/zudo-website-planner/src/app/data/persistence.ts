import { batch, computed, signal, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import { normalizeEditorPreferences } from "../../config/index.js";
import {
  createChangeSet,
  hasSelectable,
  parseProject,
  type ChangeSet,
  type PagePatchInput,
  type PlannerProject,
  type ProjectSettings,
} from "../../model/index.js";
import { readStored } from "../state/storage.js";
import {
  draftKey,
  NULL_PERSISTENCE,
  type CommitResult,
  type PersistenceAdapter,
  type PlannerStore,
  type SaveStatus,
} from "../state/store.js";
import { treeState } from "../tree/tree-state.js";

export const LOCAL_API_BASE = "/__zwp/api";
const SESSION_HEADER = "x-zwp-session";
/** Browser preference key shared with the editor settings (R07 `zudo-website-planner:editor:v1`). */
export const EDITOR_PREFERENCES_KEY = "editor:v1";

export const SAVE_MESSAGES = {
  failed: "保存に失敗しました",
  conflict: "ファイルが更新されました。最新の内容を確認してください。",
  forbidden: "編集が許可されていません。",
} as const;

type FileStatus = Exclude<SaveStatus, "idle"> | "idle";

interface FileState {
  status: FileStatus;
  message?: string;
}

/** Project fields waiting to be written. The wrapper keeps null (= remove) apart from a field with nothing to write. */
interface ProjectFields {
  settings?: { value: ProjectSettings | null };
  body?: { value: string | null };
}

interface FileQueue extends ProjectFields {
  pages: Map<string, PagePatchInput>;
  timer?: ReturnType<typeof setTimeout>;
  inflight?: Promise<void>;
}

interface Batch extends ProjectFields {
  pages: PagePatchInput[];
}

/** Local mode controls that the data UI needs beyond the PersistenceAdapter contract. */
export interface LocalController {
  /** Per-file save state. */
  readonly files: ReadonlySignal<ReadonlyMap<string, FileState>>;
  /** The project content last confirmed on disk, per file. */
  readonly saved: ReadonlySignal<ReadonlyMap<string, PlannerProject>>;
  retry(file?: string): Promise<void>;
  /** Fetches the file from disk and replaces the working copy (after the user confirmed). */
  reload(file: string): Promise<CommitResult>;
  /** Writes a whole validated project through the guarded PUT endpoint. */
  importProject(file: string, project: PlannerProject): Promise<CommitResult>;
}

const controllers = new WeakMap<PlannerStore, LocalController>();

/** The local-mode controller for a store, if its adapter writes to disk. */
export function localController(store: PlannerStore): LocalController | undefined {
  return controllers.get(store);
}

/**
 * Replaces a project's working copy and its immutable baseline together, for
 * data whose page structure may differ from what was loaded (import, reload
 * from disk). Selection is kept when the page still exists.
 */
export function rebaseProject(store: PlannerStore, file: string, project: PlannerProject, rev?: string): void {
  batch(() => {
    store.projects.value = store.projects.value.map((r) =>
      r.file === file
        ? {
            ...r,
            baseline: Object.freeze(structuredClone(project)) as PlannerProject,
            current: project,
            rev: rev ?? r.rev,
            imported: undefined,
          }
        : r,
    );
    if (file === store.activeFile.value && !hasSelectable(project.root, store.selectedId.value)) {
      store.selectedId.value = project.root.id;
      treeState(store).follow(project.root.id);
    }
    // Drafts were written against the replaced content, so they are discarded with it.
    const prefix = draftKey(file, "");
    store.drafts.value = new Map([...store.drafts.value].filter(([key]) => !key.startsWith(prefix)));
    store.rebases.value += 1;
  });
}

/** Unsaved edits of a project: against the disk copy in local mode, against the loaded baseline otherwise. */
export function pendingChanges(store: PlannerStore, file = store.activeFile.value): ChangeSet | null {
  const record = store.projects.value.find((r) => r.file === file);
  if (!record) return null;
  const base = localController(store)?.saved.value.get(file) ?? record.baseline;
  try {
    return createChangeSet(base, record.current);
  } catch {
    return null;
  }
}

function autosaveDelayMs(store: PlannerStore): number {
  return normalizeEditorPreferences(readStored(EDITOR_PREFERENCES_KEY), store.config.editor).delay * 1000;
}

const STATUS_RANK: Record<FileStatus, number> = { conflict: 5, failed: 4, saving: 3, pending: 2, saved: 1, idle: 0 };

export interface PersistenceOptions {
  fetch?: typeof fetch;
  /** Autosave delay for non-immediate edits, in ms. Defaults to the editor preference. */
  delayMs?: () => number;
}

/**
 * Creates the persistence adapter for the environment. Published output and a
 * local session without edit permission keep edits in the tab only.
 */
export function createPersistence(store: PlannerStore, options: PersistenceOptions = {}): PersistenceAdapter {
  if (store.environment !== "local" || !store.config.allowEdit || !store.session.value) return NULL_PERSISTENCE;
  return createLocalPersistence(store, options);
}

function createLocalPersistence(store: PlannerStore, options: PersistenceOptions): PersistenceAdapter {
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const delayMs = options.delayMs ?? (() => autosaveDelayMs(store));
  const queues = new Map<string, FileQueue>();
  const files: Signal<ReadonlyMap<string, FileState>> = signal(new Map());
  const saved: Signal<ReadonlyMap<string, PlannerProject>> = signal(
    new Map(store.projects.value.map((r) => [r.file, r.baseline] as const)),
  );
  const busy = signal(false);

  const queueFor = (file: string) => {
    let queue = queues.get(file);
    if (!queue) queues.set(file, (queue = { pages: new Map() }));
    return queue;
  };
  const hasWork = (queue: FileQueue) => queue.pages.size > 0 || queue.settings !== undefined || queue.body !== undefined;
  const stateOf = (file: string): FileState => files.value.get(file) ?? { status: "idle" };
  const blocked = (file: string) => {
    const status = stateOf(file).status;
    return status === "failed" || status === "conflict";
  };

  function refresh() {
    busy.value = [...queues.values()].some((q) => hasWork(q) || q.inflight !== undefined);
    let top: FileState = { status: "idle" };
    for (const state of files.value.values()) if (STATUS_RANK[state.status] > STATUS_RANK[top.status]) top = state;
    store.saveState.value = top.message ? { status: top.status, message: top.message } : { status: top.status };
  }
  function setState(file: string, status: FileStatus, message?: string) {
    const next = new Map(files.value);
    next.set(file, message ? { status, message } : { status });
    files.value = next;
    refresh();
  }

  function merge(queue: FileQueue, batch: Batch, older = false) {
    for (const patch of batch.pages) {
      const existing = queue.pages.get(patch.id);
      queue.pages.set(patch.id, older ? { ...patch, ...existing } : { ...existing, ...patch });
    }
    if (batch.settings && (!older || !queue.settings)) queue.settings = batch.settings;
    if (batch.body && (!older || !queue.body)) queue.body = batch.body;
  }

  function takeBatch(queue: FileQueue): Batch {
    const taken: Batch = { pages: [...queue.pages.values()], settings: queue.settings, body: queue.body };
    queue.pages = new Map();
    queue.settings = undefined;
    queue.body = undefined;
    return taken;
  }

  /** JSON drops undefined, so a present-but-undefined field travels as null (= remove). */
  const wirePage = (patch: PagePatchInput) =>
    Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, value === undefined ? null : value]));

  async function refreshSession(): Promise<boolean> {
    try {
      const response = await doFetch(LOCAL_API_BASE + "/session", { headers: { accept: "application/json" }, cache: "no-store" });
      if (!response.ok) return false;
      const body = (await response.json()) as { session: string | null };
      if (!body.session || body.session === store.session.value) return false;
      store.session.value = body.session;
      return true;
    } catch {
      return false;
    }
  }

  async function request(method: "PATCH" | "PUT", file: string, body: unknown, retried = false): Promise<Response> {
    const record = store.projects.value.find((r) => r.file === file);
    const response = await doFetch(LOCAL_API_BASE + "/project?file=" + encodeURIComponent(file), {
      method,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "if-match": record?.rev ?? "",
        [SESSION_HEADER]: store.session.value ?? "",
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    // A restarted dev server issues a new session; pick it up once and resend.
    if (response.status === 403 && !retried && (await refreshSession())) return request(method, file, body, true);
    return response;
  }

  async function errorMessage(response: Response): Promise<string> {
    try {
      const body = (await response.json()) as { message?: string };
      return body.message || SAVE_MESSAGES.failed;
    } catch {
      return SAVE_MESSAGES.failed;
    }
  }

  function acceptRevision(file: string, rev: string) {
    // Only the revision changes: the working copy may already hold newer edits.
    const record = store.projects.value.find((r) => r.file === file);
    if (record) store.replaceProject(file, record.current, rev);
  }

  async function sendOnce(file: string, queue: FileQueue) {
    const record = store.projects.value.find((r) => r.file === file);
    if (!record) {
      takeBatch(queue);
      return;
    }
    const snapshot = record.current;
    const taken = takeBatch(queue);
    const body: Record<string, unknown> = {};
    if (taken.pages.length) body.pages = taken.pages.map(wirePage);
    if (taken.settings) body.settings = taken.settings.value;
    if (taken.body) body.body = taken.body.value;
    setState(file, "saving");
    try {
      const response = await request("PATCH", file, body);
      if (!response.ok) {
        merge(queue, taken, true);
        if (response.status === 412) setState(file, "conflict", SAVE_MESSAGES.conflict);
        else setState(file, "failed", response.status === 403 ? SAVE_MESSAGES.forbidden : await errorMessage(response));
        return;
      }
      const rev = response.headers.get("etag") ?? ((await response.json()) as { rev?: string }).rev;
      if (!rev) throw new Error("保存結果を確認できませんでした。");
      acceptRevision(file, rev);
      const next = new Map(saved.value);
      next.set(file, snapshot);
      saved.value = next;
      setState(file, hasWork(queue) ? "pending" : "saved");
    } catch (error) {
      merge(queue, taken, true);
      setState(file, "failed", error instanceof TypeError ? SAVE_MESSAGES.failed : (error as Error).message || SAVE_MESSAGES.failed);
    }
  }

  /** Sends queued work for a file, one request at a time, until the queue is empty or blocked. */
  function pump(file: string): Promise<void> {
    const queue = queueFor(file);
    if (queue.timer !== undefined) {
      clearTimeout(queue.timer);
      queue.timer = undefined;
    }
    if (queue.inflight) return queue.inflight;
    if (!hasWork(queue) || blocked(file)) {
      refresh();
      return Promise.resolve();
    }
    const run = (async () => {
      while (hasWork(queue) && !blocked(file)) await sendOnce(file, queue);
    })();
    queue.inflight = run.finally(() => {
      queue.inflight = undefined;
      refresh();
    });
    refresh();
    return queue.inflight;
  }

  function schedule(file: string, immediate: boolean) {
    const queue = queueFor(file);
    if (blocked(file)) return;
    if (queue.timer !== undefined) clearTimeout(queue.timer);
    queue.timer = undefined;
    const wait = immediate ? 0 : delayMs();
    if (wait <= 0) void pump(file);
    else
      queue.timer = setTimeout(() => {
        queue.timer = undefined;
        void pump(file);
      }, wait);
  }

  async function flush() {
    for (;;) {
      const work = [...queues.entries()].filter(([file, q]) => q.inflight || (hasWork(q) && !blocked(file)));
      if (!work.length) return;
      await Promise.all(work.map(([file]) => pump(file)));
    }
  }

  const controller: LocalController = {
    files,
    saved,
    async retry(file) {
      const targets = file ? [file] : [...files.value.keys()];
      for (const target of targets) if (stateOf(target).status === "failed") setState(target, "pending");
      await Promise.all(targets.map((target) => pump(target)));
    },
    async reload(file) {
      const queue = queueFor(file);
      if (queue.inflight) await queue.inflight;
      try {
        const response = await doFetch(LOCAL_API_BASE + "/project?file=" + encodeURIComponent(file), {
          headers: { accept: "application/json" },
          cache: "no-store",
        });
        if (!response.ok) return { ok: false, message: await errorMessage(response) };
        const body = (await response.json()) as { project: unknown; rev: string };
        const project = parseProject(JSON.stringify(body.project));
        takeBatch(queue);
        rebaseProject(store, file, project, body.rev);
        const next = new Map(saved.value);
        next.set(file, project);
        saved.value = next;
        setState(file, "saved");
        return { ok: true };
      } catch (error) {
        return { ok: false, message: (error as Error).message || "読み込みに失敗しました。" };
      }
    },
    async importProject(file, project) {
      const queue = queueFor(file);
      if (queue.timer !== undefined) clearTimeout(queue.timer);
      queue.timer = undefined;
      if (queue.inflight) await queue.inflight;
      setState(file, "saving");
      try {
        const response = await request("PUT", file, project);
        if (!response.ok) {
          const message = response.status === 412 ? SAVE_MESSAGES.conflict : await errorMessage(response);
          setState(file, response.status === 412 ? "conflict" : hasWork(queue) ? "failed" : "saved", message);
          return { ok: false, message };
        }
        const rev = response.headers.get("etag") ?? ((await response.json()) as { rev?: string }).rev;
        takeBatch(queue);
        rebaseProject(store, file, project, rev ?? undefined);
        const next = new Map(saved.value);
        next.set(file, project);
        saved.value = next;
        setState(file, "saved");
        return { ok: true };
      } catch (error) {
        setState(file, hasWork(queue) ? "failed" : "saved");
        return { ok: false, message: (error as Error).message || SAVE_MESSAGES.failed };
      }
    },
  };
  controllers.set(store, controller);

  return {
    enqueue(file, change, options) {
      const queue = queueFor(file);
      merge(queue, {
        pages: change.pages ?? [],
        settings: change.settings !== undefined ? { value: change.settings } : undefined,
        body: change.body !== undefined ? { value: change.body } : undefined,
      });
      if (!blocked(file)) setState(file, queue.inflight ? "saving" : "pending");
      else refresh();
      schedule(file, Boolean(options?.immediate));
    },
    flush,
    busy: computed(() => busy.value),
  };
}
