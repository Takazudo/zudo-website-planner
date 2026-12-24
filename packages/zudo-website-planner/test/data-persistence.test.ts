import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { computed } from "@takazudo/zfb/zudo-react";
import { normalizeAppConfig } from "../src/config/index.js";
import { createChangeSet, findNode, parseProject, type PlannerProject } from "../src/model/index.js";
import { createPersistence, localController, pendingChanges, rebaseProject } from "../src/app/data/persistence.js";
import { draftEntries, projectFileName, reviewEntries } from "../src/app/data/review.js";
import { createPlannerStore, draftKey, type PersistenceAdapter, type PlannerStore } from "../src/app/state/store.js";
import { createLocalApi } from "../src/zfb/local-api.js";

const fixtureText = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const zzmod = () => parseProject(fixtureText("zzmod.json"));
const edited = () => parseProject(fixtureText("edited.json"));
const expected = JSON.parse(fixtureText("expected-changes.json"));

const FILE = "planner/sitemap.json";
const HOST = "127.0.0.1:3401";

function makeStore(
  environment: "local" | "published",
  project: PlannerProject,
  extra: { rev?: string; session?: string; allowEdit?: boolean } = {},
) {
  const store = createPlannerStore({
    environment,
    config: normalizeAppConfig({ allowEdit: extra.allowEdit ?? true }),
    icons: { family: "rounded", icons: {} },
    uiIcons: {},
    projects: [{ file: FILE, project }],
    revisions: extra.rev ? { [FILE]: extra.rev } : undefined,
    session: extra.session ?? null,
  });
  store.viewMode.value = "edit";
  return store;
}

/** Applies the fixture edit (products page) through store.commitPage, field by field as the UI does. */
function applyFixtureEdits(store: PlannerStore) {
  const target = findNode(edited().root, "products")!;
  expect(store.commitPage({ id: "products", props: target.props })).toEqual({ ok: true });
  expect(store.commitPage({ id: "products", body: "途中の入力" })).toEqual({ ok: true });
  expect(store.commitPage({ id: "products", body: target.body })).toEqual({ ok: true });
  expect(store.commitPage({ id: "products", icon: null })).toEqual({ ok: true });
}

describe("note flush when leaving edit mode", () => {
  function recordingStore(allowEdit: boolean) {
    const writes: unknown[] = [];
    const persistence: PersistenceAdapter = {
      enqueue: (file, change) => writes.push({ file, change }),
      flush: async () => {},
      busy: computed(() => false),
    };
    const store = makeStore("local", zzmod(), { allowEdit });
    store.setPersistence(persistence);
    return { store, writes };
  }

  it("lets a closing editor save in read mode but never when editing is disallowed", () => {
    const { store, writes } = recordingStore(true);
    store.viewMode.value = "read";
    expect(store.commitPage({ id: "products", body: "a" })).toMatchObject({ ok: false });
    expect(store.commitPage({ id: "products", body: "a" }, { immediate: true, flush: true })).toEqual({ ok: true });
    expect(writes).toHaveLength(1);
    const locked = recordingStore(false);
    expect(locked.store.commitPage({ id: "products", body: "a" }, { flush: true })).toMatchObject({ ok: false });
    expect(locked.writes).toHaveLength(0);
  });
});

describe("rebaseProject", () => {
  it("drops drafts of the replaced project and bumps the rebase counter", () => {
    const store = makeStore("local", zzmod());
    store.setDraft("products", "draft text");
    const before = store.rebases.value;
    rebaseProject(store, FILE, zzmod());
    expect(store.drafts.value.has(draftKey(FILE, "products"))).toBe(false);
    expect(store.rebases.value).toBe(before + 1);
  });
});

describe("published review data", () => {
  it("equals expected-changes.json after the fixture edits", async () => {
    const store = makeStore("published", zzmod());
    const adapter = createPersistence(store);
    store.setPersistence(adapter);
    applyFixtureEdits(store);
    await adapter.flush();
    expect(adapter.busy.value).toBe(false);
    expect(store.project.value).toEqual(edited());
    expect(store.changes.value).toEqual(expected);
    expect(pendingChanges(store)).toEqual(expected);
    const entries = reviewEntries(store.changes.value, store.index.value);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ id: "products", title: "商品一覧", path: "/products/" });
    expect(entries[0].fields.map((f) => f.label)).toEqual(["ノート", "プロパティ", "アイコン"]);
    expect(entries[0].fields[1]).toMatchObject({
      before: expect.stringContaining("status: レビュー中"),
      after: expect.stringContaining("status: 確定"),
    });
    expect(entries[0].fields[2]).toEqual({ label: "アイコン", before: "package", after: "なし" });
  });

  it("drops reverted changes and lists drafts separately", () => {
    const store = makeStore("published", zzmod());
    const original = findNode(zzmod().root, "products")!;
    store.commitPage({ id: "products", body: "changed" });
    expect(store.changeCount.value).toBe(1);
    store.commitPage({ id: "products", body: original.body });
    expect(store.changeCount.value).toBe(0);
    store.setDraft("products", "draft text");
    expect(draftEntries(store)).toEqual([{ id: "products", title: "商品一覧", path: "/products/", length: 10 }]);
    expect(store.changeCount.value).toBe(0);
  });

  it("summarizes project settings as one entry", () => {
    const base = zzmod();
    const next = structuredClone(base);
    next.settings = { ...next.settings, allowUnknown: !(base.settings?.allowUnknown ?? true) };
    const entries = reviewEntries(createChangeSet(base, next), new Map());
    expect(entries).toHaveLength(1);
    expect(entries[0].title).toBe("プロジェクト設定");
    expect(entries[0].fields[0].label).toBe("定義にないキー");
  });

  it("builds a download file name from the project name", () => {
    expect(projectFileName("Takazudo Modular")).toBe("Takazudo-Modular.json");
    expect(projectFileName("サイト/案:1")).toBe("サイト案1.json");
    expect(projectFileName("  ")).toBe("sitemap.json");
  });
});

describe("local persistence against the local API", () => {
  let root: string;
  let api: Awaited<ReturnType<typeof createLocalApi>>;
  let requests: { method: string; body: unknown }[];
  let gate: Promise<void> | null;

  const fetchViaApi: typeof fetch = async (input, init = {}) => {
    const url = String(input);
    const headers: Record<string, string> = { host: HOST };
    for (const [k, v] of Object.entries((init.headers ?? {}) as Record<string, string>)) headers[k.toLowerCase()] = v;
    const method = init.method ?? "GET";
    if (method !== "GET") headers.origin = "http://" + HOST;
    if (method !== "GET") requests.push({ method, body: JSON.parse(String(init.body)) });
    if (gate) await gate;
    const res = await api.handle({ method, url, headers, body: init.body === undefined ? undefined : String(init.body) });
    return new Response(res!.body ?? null, { status: res!.status, headers: res!.headers });
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "zwp-persist-"));
    await mkdir(join(root, "planner"));
    await writeFile(join(root, FILE), fixtureText("zzmod.json"));
    await writeFile(join(root, "planner.config.json"), JSON.stringify({ projects: [{ file: FILE }] }));
    api = await createLocalApi({ projectRoot: root, session: "s1" });
    requests = [];
    gate = null;
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function localStore() {
    const res = await fetchViaApi("/__zwp/api/session");
    const body = (await res.json()) as { session: string; revisions: Record<string, string> };
    const store = makeStore("local", zzmod(), { rev: body.revisions[FILE], session: body.session });
    const adapter = createPersistence(store, { fetch: fetchViaApi, delayMs: () => 20 });
    store.setPersistence(adapter);
    return { store, adapter };
  }

  it("coalesces edits per page, writes the file and keeps selection", async () => {
    const { store, adapter } = await localStore();
    store.select("products");
    applyFixtureEdits(store);
    expect(store.saveState.value.status).toBe("pending");
    expect(adapter.busy.value).toBe(true);
    await adapter.flush();
    expect(requests).toHaveLength(1);
    expect((requests[0].body as { pages: unknown[] }).pages).toHaveLength(1);
    expect(store.saveState.value.status).toBe("saved");
    expect(adapter.busy.value).toBe(false);
    expect(JSON.parse(await readFile(join(root, FILE), "utf8"))).toEqual(JSON.parse(fixtureText("edited.json")));
    expect(store.selectedId.value).toBe("products");
    expect(pendingChanges(store)?.pages).toEqual([]);
    const rev = (await (await fetchViaApi("/__zwp/api/project?file=" + FILE)).json()) as { rev: string };
    expect(store.record.value.rev).toBe(rev.rev);
  });

  it("sends edits made while saving in the next request", async () => {
    const { store, adapter } = await localStore();
    let release!: () => void;
    gate = new Promise((resolve) => (release = resolve));
    store.commitPage({ id: "products", body: "first" }, { immediate: true });
    await Promise.resolve();
    expect(store.saveState.value.status).toBe("saving");
    store.commitPage({ id: "products", body: "second" });
    store.commitPage({ id: "home", icon: null }, { immediate: true });
    gate = null;
    release();
    await adapter.flush();
    expect(requests.map((r) => r.body)).toEqual([
      { pages: [{ id: "products", body: "first" }] },
      {
        pages: [
          { id: "products", body: "second" },
          { id: "home", icon: null },
        ],
      },
    ]);
    const disk = JSON.parse(await readFile(join(root, FILE), "utf8"));
    expect(findNode(disk.root, "products")!.body).toBe("second");
    expect(disk.root.icon).toBeUndefined();
    expect(store.saveState.value.status).toBe("saved");
  });

  it("stops on a stale revision, keeps the edits and reloads from disk on request", async () => {
    const { store, adapter } = await localStore();
    const outside = zzmod();
    outside.name = "edited on disk";
    await writeFile(join(root, FILE), JSON.stringify(outside, null, 2) + "\n");
    store.commitPage({ id: "products", body: "mine" }, { immediate: true });
    await adapter.flush();
    expect(store.saveState.value.status).toBe("conflict");
    expect(store.hasUnsavedWork()).toBe(true);
    store.commitPage({ id: "products", body: "mine 2" }, { immediate: true });
    await adapter.flush();
    expect(requests).toHaveLength(1);
    expect(pendingChanges(store)?.pages.map((p) => p.after.body)).toEqual(["mine 2"]);
    expect(JSON.parse(await readFile(join(root, FILE), "utf8")).name).toBe("edited on disk");
    const result = await localController(store)!.reload(FILE);
    expect(result).toEqual({ ok: true });
    expect(store.project.value.name).toBe("edited on disk");
    expect(store.saveState.value.status).toBe("saved");
    store.commitPage({ id: "products", body: "after reload" }, { immediate: true });
    await adapter.flush();
    expect(store.saveState.value.status).toBe("saved");
    expect(findNode(JSON.parse(await readFile(join(root, FILE), "utf8")).root, "products")!.body).toBe("after reload");
  });

  it("reports a failure with retry and picks up a new session", async () => {
    const { store, adapter } = await localStore();
    store.session.value = "wrong";
    store.commitPage({ id: "products", body: "x" }, { immediate: true });
    await adapter.flush();
    // 403 → refetched /session → resent with the fresh session.
    expect(store.session.value).toBe("s1");
    expect(store.saveState.value.status).toBe("saved");

    await writeFile(join(root, "planner.config.json"), JSON.stringify({ allowEdit: false, projects: [{ file: FILE }] }));
    store.commitPage({ id: "products", body: "y" }, { immediate: true });
    await adapter.flush();
    expect(store.saveState.value).toEqual({ status: "failed", message: "編集が許可されていません。" });
    await writeFile(join(root, "planner.config.json"), JSON.stringify({ projects: [{ file: FILE }] }));
    await localController(store)!.retry();
    expect(store.saveState.value.status).toBe("saved");
    expect(findNode(JSON.parse(await readFile(join(root, FILE), "utf8")).root, "products")!.body).toBe("y");
  });

  it("saves the project note, and keeps the newest one when a failed save is retried", async () => {
    const { store, adapter } = await localStore();
    const disk = async () => JSON.parse(await readFile(join(root, FILE), "utf8")) as PlannerProject;
    store.commitProjectNote("最初", { immediate: true });
    expect(adapter.busy.value).toBe(true);
    await adapter.flush();
    expect(requests.map((r) => r.body)).toEqual([{ body: "最初" }]);
    expect(Object.keys(await disk()).slice(0, 3)).toEqual(["version", "name", "body"]);
    expect(pendingChanges(store)?.projectChanges).toBeUndefined();

    const config = (allowEdit: boolean) =>
      writeFile(join(root, "planner.config.json"), JSON.stringify({ allowEdit, projects: [{ file: FILE }] }));
    await config(false);
    store.commitProjectNote("失敗", { immediate: true });
    await adapter.flush();
    expect(store.saveState.value.status).toBe("failed");
    expect(adapter.busy.value).toBe(true);
    // Removing the note is a newer edit than the failed text, so the text must not come back.
    store.commitProjectNote(null, { immediate: true });
    store.commitPage({ id: "products", body: "y" }, { immediate: true });
    await config(true);
    await localController(store)!.retry();
    expect(requests.at(-1)!.body).toEqual({ pages: [{ id: "products", body: "y" }], body: null });
    expect(await disk()).not.toHaveProperty("body");
    expect(store.saveState.value.status).toBe("saved");
  });

  it("puts a note from a failed save back in the queue behind newer edits", async () => {
    const { store, adapter } = await localStore();
    let release!: () => void;
    gate = new Promise((resolve) => (release = resolve));
    store.session.value = "wrong";
    await writeFile(join(root, "planner.config.json"), JSON.stringify({ allowEdit: false, projects: [{ file: FILE }] }));
    store.commitProjectNote("古い", { immediate: true });
    await Promise.resolve();
    store.commitProjectNote(null);
    gate = null;
    release();
    await adapter.flush();
    expect(store.saveState.value.status).toBe("failed");
    await writeFile(join(root, "planner.config.json"), JSON.stringify({ projects: [{ file: FILE }] }));
    store.session.value = "s1";
    await localController(store)!.retry();
    expect(requests.at(-1)!.body).toEqual({ body: null });
  });

  it("sends settings with renamed pages in one request", async () => {
    const { store, adapter } = await localStore();
    const settings = structuredClone(store.project.value.settings ?? {});
    const first = settings.properties![0];
    const renamed = first.key + "Renamed";
    settings.properties![0] = { ...first, key: renamed };
    expect(store.commitSettings(settings, { renames: { [first.key]: renamed } })).toEqual({ ok: true });
    await adapter.flush();
    expect(requests).toHaveLength(1);
    const body = requests[0].body as { settings: unknown; pages: unknown[] };
    expect(body.settings).toEqual(settings);
    expect(body.pages.length).toBeGreaterThan(0);
    const disk = JSON.parse(await readFile(join(root, FILE), "utf8")) as PlannerProject;
    expect(disk.settings).toEqual(settings);
    expect(disk).toEqual(store.project.value);
  });

  it("imports a whole project through PUT and rebases", async () => {
    const { store } = await localStore();
    const next = parseProject(fixtureText("minimal.json"));
    const result = await localController(store)!.importProject(FILE, next);
    expect(result).toEqual({ ok: true });
    expect(JSON.parse(await readFile(join(root, FILE), "utf8"))).toEqual(next);
    expect(store.record.value.baseline).toEqual(next);
    expect(store.changeCount.value).toBe(0);
    expect(store.selectedId.value).toBe(next.root.id);
  });

  it("does nothing in published mode", () => {
    const store = makeStore("published", zzmod());
    const adapter = createPersistence(store, { fetch: fetchViaApi });
    adapter.enqueue(FILE, { pages: [{ id: "products", body: "x" }] }, { immediate: true });
    expect(requests).toEqual([]);
    expect(localController(store)).toBeUndefined();
  });
});
