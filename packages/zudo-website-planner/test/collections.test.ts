import { readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { filterMembers, MEMBER_PAGE_SIZE, windowFor } from "../src/app/collections/collection-state.js";
import { branchIds, initialClosed, visibleMap } from "../src/app/map/map-state.js";
import {
  initialTreeClosed,
  nodeTrail,
  scopeForSelection,
  SEARCH_RENDER_LIMIT,
  searchTree,
  treeBranchIds,
} from "../src/app/tree/tree-state.js";
import { validateProjectFile } from "../src/cli/validate-file.js";
import {
  applyPagePatches,
  applySettingsChange,
  createChangeSet,
  findCollection,
  findNode,
  flattenTree,
  hasSelectable,
  indexCollections,
  indexTree,
  MAX_COLLECTION_PAGES,
  MAX_PAGES,
  parseProject,
  projectStats,
  serializeProject,
  undefinedPropertyKeys,
  validateProject,
  type CollectionPage,
  type PlannerProject,
} from "../src/model/index.js";

const fixtureText = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const fixture = (name: string) => JSON.parse(fixtureText(name)) as PlannerProject;
const schema = JSON.parse(readFileSync(new URL("../schema/sitemap.schema.json", import.meta.url), "utf8"));
const matchesSchema = new Ajv2020({ allErrors: true, strict: false }).compile(schema);

const members = (count: number, prefix = "fn"): CollectionPage[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    title: `Field Note ${i + 1}`,
    path: `/field-notes/${prefix}-${i + 1}/`,
  }));

const large = (count = 1500): PlannerProject => ({
  version: 2,
  name: "Large collection",
  root: {
    id: "home",
    title: "Home",
    path: "/",
    children: [
      {
        id: "field-notes",
        title: "Field Notes",
        path: "/field-notes/",
        collections: [{ id: "articles", title: "Articles", pages: members(count) }],
      },
    ],
  },
});

describe("collection format", () => {
  it("accepts collections with zero, one and many pages and counts only real pages", () => {
    const project = fixture("collections.json");
    expect(matchesSchema(project)).toBe(true);
    expect(validateProject(project)).toEqual({ pageCount: 7, depth: 4, collectionCount: 2, collectionPageCount: 3 });
    expect(projectStats(project)).toEqual({ pages: 7, depth: 4, collections: 2, collectionPages: 3 });
    const one = large(1);
    expect(validateProject(one)).toMatchObject({ pageCount: 3, collectionCount: 1, collectionPageCount: 1 });
    expect(validateProject(large(1500))).toMatchObject({ pageCount: 1502, collectionPageCount: 1500 });
  });

  it("round-trips without loss and leaves projects without collections unchanged", () => {
    const text = serializeProject(fixture("collections.json"));
    expect(serializeProject(parseProject(text))).toBe(text);
    for (const name of ["zzmod.json", "guides.json", "minimal.json", "edited.json"]) {
      const raw = fixtureText(name);
      const project = parseProject(raw);
      expect(JSON.stringify(project)).toBe(JSON.stringify(JSON.parse(raw)));
      expect(validateProject(project).collectionCount).toBe(0);
      expect(matchesSchema(project)).toBe(true);
    }
  });

  const broken = (mutate: (project: PlannerProject) => void) => {
    const project = fixture("collections.json");
    mutate(project);
    return project;
  };
  const articles = (p: PlannerProject) => p.root.children![0].collections![0];

  it.each([
    ["a member id that repeats a page id", (p: PlannerProject) => (articles(p).pages[0].id = "field-notes"), /id が重複/],
    ["a collection id that repeats a page id", (p: PlannerProject) => (articles(p).id = "fn-moss"), /id が重複/],
    ["a member path that repeats a page path", (p: PlannerProject) => (articles(p).pages[1].path = "/field-notes/"), /path が重複/],
    ["the same member twice", (p: PlannerProject) => articles(p).pages.push(structuredClone(articles(p).pages[0])), /id が重複/],
    ["children on a member", (p: PlannerProject) => Object.assign(articles(p).pages[0], { children: [] }), /children は持てません/],
    [
      "a collection inside a member",
      (p: PlannerProject) => Object.assign(articles(p).pages[0], { collections: [] }),
      /collections は持てません/,
    ],
    ["a path on a collection", (p: PlannerProject) => Object.assign(articles(p), { path: "/x/" }), /path は持てません/],
    ["a collection without pages", (p: PlannerProject) => delete (articles(p) as { pages?: unknown }).pages, /pages にページの配列/],
    ["a collection without a title", (p: PlannerProject) => (articles(p).title = " "), /title が必要/],
    ["collections that are not an array", (p: PlannerProject) => Object.assign(p.root, { collections: {} }), /collections は配列/],
    ["a member without a path", (p: PlannerProject) => delete (articles(p).pages[2] as { path?: string }).path, /path は/],
    ["an invalid member prop", (p: PlannerProject) => (articles(p).pages[0].props = [{ key: "published", value: 3 }]), /Published/],
  ])("rejects %s", (_, mutate, message) => {
    const project = broken(mutate);
    expect(() => validateProject(project)).toThrow(message);
  });

  it("checks the structural schema for the same mistakes", () => {
    expect(matchesSchema(broken((p) => Object.assign(articles(p).pages[0], { children: [] })))).toBe(false);
    expect(matchesSchema(broken((p) => Object.assign(articles(p), { path: "/x/" })))).toBe(false);
    expect(matchesSchema(broken((p) => delete (articles(p) as { pages?: unknown }).pages))).toBe(false);
  });

  it("applies separate limits to drawn nodes and collection pages", () => {
    expect(() => validateProject(large(MAX_COLLECTION_PAGES))).not.toThrow();
    expect(() => validateProject(large(MAX_COLLECTION_PAGES + 1))).toThrow(/コレクションのページは合計/);
    const crowded = large(0);
    crowded.root.children![0].collections = Array.from({ length: MAX_PAGES - 1 }, (_, i) => ({ id: "c" + i, title: "C" + i, pages: [] }));
    expect(() => validateProject(crowded)).toThrow(/500/);
    crowded.root.children![0].collections!.pop();
    expect(() => validateProject(crowded)).not.toThrow();
  });

  it("locates collection errors by their JSON path in the CLI check", async () => {
    const dir = await mkdtemp(join(tmpdir(), "zwp-collections-"));
    try {
      const bad = broken((p) => Object.assign(articles(p).pages[1], { children: [] }));
      await writeFile(join(dir, "sitemap.json"), JSON.stringify(bad, null, 2));
      const report = await validateProjectFile("sitemap.json", join(dir, "sitemap.json"));
      expect(report.ok).toBe(false);
      expect(report.errors[0]).toContain("root.children[0].collections[0].pages[1]");
      await writeFile(join(dir, "sitemap.json"), JSON.stringify(fixture("collections.json"), null, 2));
      expect(await validateProjectFile("sitemap.json", join(dir, "sitemap.json"))).toMatchObject({
        ok: true,
        pageCount: 7,
        collectionCount: 2,
        collectionPageCount: 3,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("collection pages in the model", () => {
  it("indexes members with their collection and keeps tree order", () => {
    const project = fixture("collections.json");
    const flat = flattenTree(project.root).map((entry) => entry.node.id);
    expect(flat).toEqual(["home", "field-notes", "field-notes-about", "fn-first-light", "fn-tide-tables", "fn-moss", "travel-notes"]);
    const entry = indexTree(project.root).get("fn-moss")!;
    expect(entry).toMatchObject({ parentId: "field-notes", collectionId: "field-notes-articles", index: 2 });
    expect(entry.ancestry).toEqual(["home", "field-notes", "field-notes-articles", "fn-moss"]);
    expect(indexCollections(project.root).get("travel-notes-drafts")).toMatchObject({ parentId: "travel-notes", index: 0 });
    expect(findNode(project.root, "fn-tide-tables")?.label).toBe("Tide tables");
    expect(findCollection(project.root, "field-notes-articles")?.pages).toHaveLength(3);
    expect(hasSelectable(project.root, "travel-notes-drafts")).toBe(true);
    expect(hasSelectable(project.root, "missing")).toBe(false);
  });

  it("edits a member like any page and reports it in the change set", () => {
    const base = fixture("collections.json");
    const next = applyPagePatches(base, [{ id: "fn-tide-tables", body: "Updated", props: [{ key: "published", value: "2026-02-01" }] }]);
    expect(findNode(next.root, "fn-tide-tables")?.body).toBe("Updated");
    expect(findNode(base.root, "fn-tide-tables")?.body).toBeUndefined();
    const changes = createChangeSet(base, next);
    expect(changes.pages).toEqual([
      {
        id: "fn-tide-tables",
        path: "/field-notes/tide-tables/",
        before: {},
        after: { body: "Updated", props: [{ key: "published", value: "2026-02-01" }] },
      },
    ]);
  });

  it("treats a changed membership as a different structure instead of losing it silently", () => {
    const base = fixture("collections.json");
    const moved = structuredClone(base);
    moved.root.children![0].collections![0].pages.pop();
    expect(() => createChangeSet(base, moved)).toThrow(/コレクション/);
    const removed = structuredClone(base);
    delete removed.root.children![1].collections;
    expect(() => createChangeSet(base, removed)).toThrow(/コレクション/);
  });

  it("migrates renamed property keys on member pages", () => {
    const base = fixture("collections.json");
    const next = applySettingsChange(base, { properties: [{ key: "date", type: "text" }] }, { renames: { published: "date" } });
    expect(findNode(next.root, "fn-first-light")?.props).toEqual([{ key: "date", value: "2026-01-04" }]);
    expect(undefinedPropertyKeys(base, { properties: [] }).get("published")).toEqual(["fn-first-light"]);
  });
});

describe("collections in the tree, search and map", () => {
  const project = fixture("collections.json");

  it("finds members and collections and names the collection of a member", () => {
    const matches = searchTree(project.root, "tide");
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({ kind: "page", depth: 3 });
    if (matches[0].kind !== "page") throw new Error("page expected");
    expect(matches[0].collection?.id).toBe("field-notes-articles");
    expect(matches[0].holder?.id).toBe("field-notes");
    const kinds = searchTree(project.root, "articles").map((m) => m.kind);
    expect(kinds).toEqual(["collection"]);
  });

  it("finds a page near the end of a large collection", () => {
    const big = large(1500);
    const hit = searchTree(big.root, "Field Note 1499");
    expect(hit.map((m) => (m.kind === "page" ? m.node.id : m.collection.id))).toEqual(["fn-1499"]);
    expect(searchTree(big.root, "field note").length).toBeGreaterThan(SEARCH_RENDER_LIMIT);
  });

  it("resolves trails and scopes through collections", () => {
    expect(nodeTrail(project.root, "fn-moss")?.map((n) => n.id)).toEqual(["home", "field-notes", "fn-moss"]);
    expect(nodeTrail(project.root, "travel-notes-drafts")?.map((n) => n.id)).toEqual(["home", "travel-notes"]);
    expect(scopeForSelection(project.root, "field-notes", "fn-moss")).toBe("field-notes");
    expect(scopeForSelection(project.root, "field-notes", "travel-notes-drafts")).toBeNull();
  });

  it("draws one node per collection and none of its pages", () => {
    const big = large(1500);
    const { entries, tree } = visibleMap(big.root, new Set());
    expect(entries.map((e) => `${e.kind}:${e.id}`)).toEqual(["page:home", "page:field-notes", "collection:articles"]);
    expect(tree.children[0].children).toEqual([{ id: "articles", children: [] }]);
    const folded = visibleMap(big.root, new Set(["field-notes"]));
    expect(folded.entries.map((e) => e.id)).toEqual(["home", "field-notes"]);
    expect(branchIds(project.root)).toEqual(["field-notes", "travel-notes"]);
    expect(treeBranchIds(project.root)).toEqual(["field-notes", "travel-notes"]);
    expect(initialClosed(big.root, "fn-1500").size).toBe(0);
    expect(initialTreeClosed(big.root).size).toBe(0);
  });

  it("filters members and keeps a returning member inside the mounted window", () => {
    const collection = large(1500).root.children![0].collections![0];
    expect(filterMembers(collection, "")).toBe(collection.pages);
    expect(filterMembers(collection, "/fn-1500/").map((p) => p.id)).toEqual(["fn-1500"]);
    expect(filterMembers(collection, "note 15").length).toBe(12);
    const first = { start: 0, limit: MEMBER_PAGE_SIZE };
    expect(windowFor(3, first)).toBe(first);
    expect(windowFor(1496, first)).toEqual({ start: 1450, limit: MEMBER_PAGE_SIZE });
    expect(windowFor(120, { start: 50, limit: 100 })).toEqual({ start: 50, limit: 100 });
  });
});
