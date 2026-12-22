import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { normalizeAppConfig } from "../src/config/index.js";
import {
  applyPagePatches,
  applyProjectPatch,
  changeSetInstructions,
  countChanges,
  createChangeSet,
  findCollection,
  findNode,
  parseProject,
  validateProject,
  type MarkDefinition,
  type PlannerProject,
} from "../src/model/index.js";
import { reviewEntries } from "../src/app/data/review.js";
import { rebaseProject } from "../src/app/data/persistence.js";
import { settingsFromDrafts } from "../src/app/details/property-format.js";
import { mapState } from "../src/app/map/map-state.js";
import { marksState } from "../src/app/marks/marks-state.js";
import { markCardStyle } from "../src/app/marks/mark-colors.js";
import { createPlannerStore, type PersistenceAdapter } from "../src/app/state/store.js";
import { createLocalApi } from "../src/zfb/local-api.js";

const FILE = "planner/sitemap.json";
const schema = JSON.parse(readFileSync(new URL("../schema/sitemap.schema.json", import.meta.url), "utf8"));
const matchesSchema = new Ajv2020({ allErrors: true, strict: false }).compile(schema);

const LEGEND: MarkDefinition[] = [
  { id: "check", color: "yellow", label: "詳細を確認" },
  { id: "layout", color: "green", label: "独自レイアウト" },
  { id: "video", color: "purple", label: "YouTube動画あり" },
];

const page = (id: string, extra: object = {}) => ({ id, title: "Page " + id, path: "/" + id + "/", ...extra });
const plain = (): PlannerProject =>
  ({
    version: 2,
    name: "test",
    root: {
      ...page("home"),
      path: "/",
      children: [page("a", { children: [page("a1"), page("a2")] }), page("b")],
      collections: [{ id: "posts", title: "Posts", pages: [page("p1"), page("p2")] }],
    },
  }) as PlannerProject;
const withLegend = (): PlannerProject => {
  const { root, ...head } = plain();
  return { ...head, settings: { allowUnknown: true, marks: structuredClone(LEGEND) }, root };
};

function makeStore(project: PlannerProject, viewMode: "read" | "edit" = "edit") {
  const store = createPlannerStore({
    environment: "published",
    config: normalizeAppConfig({}),
    icons: { family: "rounded", icons: {} },
    uiIcons: {},
    projects: [{ file: FILE, project }],
    session: null,
  });
  store.viewMode.value = viewMode;
  let writes = 0;
  store.setPersistence({ enqueue: () => void writes++, flush: async () => {} } as unknown as PersistenceAdapter);
  return { store, state: marksState(store), writes: () => writes };
}
const marksOf = (project: PlannerProject, id: string) => (findNode(project.root, id) ?? findCollection(project.root, id))?.marks;

describe("mark data", () => {
  it("accepts marks on pages, members and collections, in the validator and the schema", () => {
    const project = withLegend();
    findNode(project.root, "a1")!.marks = ["check", "video"];
    findNode(project.root, "p1")!.marks = ["layout"];
    findCollection(project.root, "posts")!.marks = ["check"];
    expect(() => validateProject(project)).not.toThrow();
    expect(matchesSchema(project)).toBe(true);
    expect(parseProject(JSON.stringify(project))).toEqual(project);
  });

  it.each<[string, object]>([
    ["nine marks", Array.from({ length: 9 }, (_, i) => ({ id: "m" + i, color: "red", label: "L" + i }))],
    ["an unknown color", [{ id: "x", color: "orange", label: "X" }]],
    ["a blank label", [{ id: "x", color: "red", label: " " }]],
    ["a long label", [{ id: "x", color: "red", label: "x".repeat(41) }]],
    ["an extra key", [{ id: "x", color: "red", label: "X", note: 1 }]],
  ])("rejects %s in the validator and the schema", (_name, marks) => {
    const project = { ...withLegend(), settings: { marks } };
    expect(() => validateProject(project)).toThrow();
    expect(matchesSchema(project)).toBe(false);
  });

  it.each<[string, object]>([
    ["a repeated id", { id: "check" }],
    ["a repeated color", { color: "yellow" }],
    ["a repeated label", { label: "詳細を確認" }],
    ["an untrimmed label", { label: " X" }],
  ])("rejects %s", (_name, change) => {
    const project = withLegend();
    Object.assign(project.settings!.marks![1]!, change);
    expect(() => validateProject(project)).toThrow();
  });

  it("names the page and the id of an unknown mark, and rejects repeats", () => {
    const project = withLegend();
    findNode(project.root, "a1")!.marks = ["nope"];
    expect(() => validateProject(project)).toThrow(/a1.*nope/s);
    findNode(project.root, "a1")!.marks = ["check", "check"];
    expect(() => validateProject(project)).toThrow();
  });

  it("patches marks on a collection, and nothing else there", () => {
    const project = withLegend();
    const next = applyPagePatches(project, [
      { id: "posts", marks: ["check"] },
      { id: "p2", marks: ["video"] },
    ]);
    expect(marksOf(next, "posts")).toEqual(["check"]);
    expect(marksOf(next, "p2")).toEqual(["video"]);
    expect(marksOf(project, "posts")).toBeUndefined();
    expect(() => applyPagePatches(project, [{ id: "posts", body: "x" }])).toThrow();
    expect("marks" in findCollection(applyPagePatches(next, [{ id: "posts", marks: null }]).root, "posts")!).toBe(false);
  });

  it("validates once, so a removed mark and its pages can change together", () => {
    const marked = applyPagePatches(withLegend(), [{ id: "a", marks: ["check"] }]);
    const settings = { ...marked.settings, marks: LEGEND.slice(1) };
    expect(() => applyProjectPatch(marked, { settings })).toThrow(/check/);
    expect(marksOf(applyProjectPatch(marked, { settings, pages: [{ id: "a", marks: null }] }), "a")).toBeUndefined();
  });
});

describe("mark changes", () => {
  it("lists collections only when one changed, and counts and reviews them", () => {
    const base = withLegend();
    const pagesOnly = createChangeSet(base, applyPagePatches(base, [{ id: "a", marks: ["check"] }]));
    expect(pagesOnly).not.toHaveProperty("collections");
    const next = applyPagePatches(base, [
      { id: "a", marks: ["check"] },
      { id: "posts", marks: ["layout", "video"] },
    ]);
    const changes = createChangeSet(base, next);
    expect(changes.collections).toEqual([{ id: "posts", before: {}, after: { marks: ["layout", "video"] } }]);
    expect(countChanges(changes)).toBe(2);
    expect(changeSetInstructions(changes)).toContain("collections の各要素");
    expect(changeSetInstructions(pagesOnly)).not.toContain("collections の各要素");
    const { store } = makeStore(next);
    const entries = reviewEntries(changes, store.index.value, store.collections.value, next.settings);
    expect(entries.map((entry) => entry.title)).toEqual(["Page a", "Posts"]);
    expect(entries[1]!.fields).toEqual([{ label: "マーク", before: "なし", after: expect.stringContaining("YouTube動画あり") }]);
  });

  it("keeps the legend when property definitions are edited", () => {
    const { settings } = withLegend();
    const result = settingsFromDrafts(settings, [], true);
    expect(JSON.stringify(result)).toContain("YouTube動画あり");
  });
});

describe("bulk marking and undo", () => {
  it("writes many nodes once and undoes them once", () => {
    const { store, state, writes } = makeStore(withLegend());
    const ids = ["a", "a1", "a2", "b", "p1", "posts"];
    state.toggleMark("check", ids);
    expect(writes()).toBe(1);
    expect(ids.map((id) => marksOf(store.project.value, id))).toEqual(ids.map(() => ["check"]));
    expect(state.toast.value?.text).toBe("6 件に「詳細を確認」を付けました");
    expect(state.presence("check", [...ids, "p2"])).toBe("mixed");
    state.toggleMark("check", [...ids, "p2"]);
    expect(state.toast.value?.text).toBe("1 ページに「詳細を確認」を付けました");
    expect(state.presence("check", [...ids, "p2"])).toBe("true");
    state.undo();
    state.undo();
    expect(writes()).toBe(4);
    expect(store.project.value).toEqual(withLegend());
    expect(store.changeCount.value).toBe(0);
    expect(state.undo()).toBe(false);
    state.redo();
    expect(marksOf(store.project.value, "posts")).toEqual(["check"]);
  });

  it("stores marks in legend order", () => {
    const { store, state } = makeStore(withLegend());
    for (const id of ["video", "check", "layout"]) state.toggleMark(id, ["a"]);
    expect(marksOf(store.project.value, "a")).toEqual(["check", "layout", "video"]);
  });

  it("an undo leaves notes edited in between alone", () => {
    const { store, state } = makeStore(withLegend());
    state.toggleMark("check", ["a"]);
    store.commitPage({ id: "a", body: "later note" });
    state.undo();
    expect(findNode(store.project.value.root, "a")).toMatchObject({ body: "later note" });
    expect(marksOf(store.project.value, "a")).toBeUndefined();
  });

  it("deleting a used mark cleans every node in one write; undo restores both", () => {
    const { store, state, writes } = makeStore(withLegend());
    state.toggleMark("check", ["a", "posts"]);
    state.toggleMark("video", ["a"]);
    const before = JSON.stringify(store.project.value);
    expect(state.saveLegend(LEGEND.slice(1), "saved")).toEqual({ ok: true });
    expect(writes()).toBe(3);
    expect(marksOf(store.project.value, "a")).toEqual(["video"]);
    expect(store.project.value.root.collections![0]).not.toHaveProperty("marks");
    state.undo();
    expect(JSON.stringify(store.project.value)).toBe(before);
  });

  it("undoing the first legend gives a project without settings back byte for byte", () => {
    const { store, state } = makeStore(plain());
    state.saveLegend(LEGEND, "saved");
    expect(Object.keys(store.project.value)).toEqual(["version", "name", "settings", "root"]);
    state.undo();
    expect(JSON.stringify(store.project.value)).toBe(JSON.stringify(plain()));
    state.redo();
    state.saveLegend([], "saved");
    expect(JSON.stringify(store.project.value)).toBe(JSON.stringify(plain()));
  });

  it("the history ends when the project is replaced from disk or by an import, not by a new revision", () => {
    const { store, state } = makeStore(withLegend());
    state.toggleMark("check", ["a"]);
    rebaseProject(store, FILE, withLegend(), "rev-2");
    expect(state.undo()).toBe(false);
    state.toggleMark("check", ["a"]);
    store.replaceProject(FILE, store.project.value, "rev-3");
    expect(state.undo()).toBe(true);
    state.redo();
    store.replaceProject(FILE, withLegend());
    expect(state.undo()).toBe(false);
    state.toggleMark("check", ["a"]);
    rebaseProject(store, FILE, withLegend());
    expect(state.undo()).toBe(false);
  });

  it("does nothing in read mode", () => {
    const { store, state, writes } = makeStore(withLegend());
    state.toggleMark("check", ["a"]);
    store.selectMany(["a", "b"]);
    store.viewMode.value = "read";
    expect(store.selection.value.size).toBe(1);
    state.toggleMark("layout", ["a"]);
    expect(state.undo()).toBe(false);
    expect(state.redo()).toBe(false);
    expect(writes()).toBe(1);
  });
});

describe("selection and highlight", () => {
  it("keeps a primary page inside the selection and adds descendants", () => {
    const { store, state } = makeStore(withLegend());
    store.selectMany(["a", "posts"]);
    expect(store.selection.value.has(store.selectedId.value)).toBe(true);
    expect(new Set(state.below.value)).toEqual(new Set(["a1", "a2", "p1", "p2"]));
    store.select("b");
    expect([...store.selection.value]).toEqual(["b"]);
  });

  it("does not bring a group back after a visit to another project", () => {
    const { store } = makeStore(withLegend());
    store.projects.value = [...store.projects.value, { ...store.projects.value[0]!, file: "planner/other.json" }];
    store.selectMany(["home", "a", "b"], "home");
    store.switchProject("planner/other.json");
    store.switchProject(FILE);
    expect([...store.selection.value]).toEqual(["home"]);
  });

  it("clearing a group whose primary was folded away selects the folded page", () => {
    const { store, state } = makeStore(withLegend());
    const map = mapState(store);
    map.setClosed(new Set());
    store.selectMany(["a1", "a2"]);
    map.setClosed(new Set(["a"]));
    state.clearSelection();
    expect([...store.selection.value]).toEqual(["a"]);
  });

  it("counts matches past the tile limit apart from folded ones", () => {
    const project = withLegend();
    findCollection(project.root, "posts")!.pages = Array.from({ length: 250 }, (_, i) => page("m" + i)) as never;
    const { state } = makeStore(project);
    state.toggleMark("check", ["m0", "m220"]);
    state.toggleHighlight("check");
    expect(state.hiddenMatches.value).toBe(1);
    expect(state.undrawableMatches.value).toBe(1);
    state.openMatches();
    expect(state.hiddenMatches.value).toBe(0);
    const posts = findCollection(project.root, "posts")!;
    posts.pages[220]!.marks = ["check"];
    expect(state.hiddenMarks(posts, 200).count).toBe(1);
  });

  it("leaves hidden marks out of the map only, per project, without a write", () => {
    const project = withLegend();
    findNode(project.root, "a")!.marks = ["check", "video"];
    findNode(project.root, "a1")!.marks = ["check"];
    findNode(project.root, "a2")!.marks = ["check", "layout"];
    const { state, writes } = makeStore(project, "read");
    state.toggleOnMap("check");
    expect(state.mapMarksOf("a").map(({ id }) => id)).toEqual(["video"]);
    expect(state.marksOf("a").map(({ id }) => id)).toEqual(["check", "video"]);
    const hidden = state.hiddenMarks(findNode(project.root, "a")!);
    expect(hidden.marks.map(({ id }) => id)).toEqual(["layout"]);
    expect(hidden.count).toBe(1);
    state.toggleHighlight("check");
    expect(state.matches.value).toHaveLength(3);
    state.toggleOnMap("check");
    expect(state.mapMarksOf("a")).toHaveLength(2);
    expect(writes()).toBe(0);
  });

  it("lights the nearest drawn node for a folded match", () => {
    const { state } = makeStore(withLegend());
    state.toggleMark("video", ["p1", "b"]);
    state.toggleHighlight("video");
    expect(new Set(state.matches.value)).toEqual(new Set(["p1", "b"]));
    expect(state.lit.value!.has("posts")).toBe(true);
    expect(state.lit.value!.has("a")).toBe(false);
    expect(state.hiddenMatches.value).toBe(1);
    state.clearHighlight();
    expect(state.lit.value).toBeNull();
  });

  it("splits the tint into equal hard stops", () => {
    expect(markCardStyle([])).toEqual({});
    expect(JSON.stringify(markCardStyle(LEGEND.slice(0, 2)))).toContain("100deg");
  });
});

it("the local API saves the legend and marks in one request", async () => {
  const root = await mkdtemp(join(tmpdir(), "zwp-marks-"));
  try {
    await mkdir(join(root, "planner"));
    await writeFile(join(root, FILE), JSON.stringify(plain(), null, 2) + "\n");
    await writeFile(join(root, "planner.config.json"), JSON.stringify({ projects: [{ file: FILE }] }));
    const api = await createLocalApi({ projectRoot: root, session: "s" });
    const headers = { host: "127.0.0.1:3401", origin: "http://127.0.0.1:3401", "content-type": "application/json", "x-zwp-session": "s" };
    const url = "/__zwp/api/project?file=" + FILE;
    const { rev } = JSON.parse((await api.handle({ method: "GET", url, headers }))!.body as string) as { rev: string };
    const pages = [
      { id: "a", marks: ["check"] },
      { id: "posts", marks: ["video"] },
    ];
    const body = JSON.stringify({ settings: { marks: LEGEND }, pages });
    expect((await api.handle({ method: "PATCH", url, headers: { ...headers, "if-match": rev }, body }))!.status).toBe(200);
    const saved = parseProject(await readFile(join(root, FILE), "utf8"));
    expect(saved.settings).toEqual({ marks: LEGEND });
    expect(marksOf(saved, "a")).toEqual(["check"]);
    expect(marksOf(saved, "posts")).toEqual(["video"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
