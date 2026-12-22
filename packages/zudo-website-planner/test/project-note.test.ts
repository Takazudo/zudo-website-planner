import { describe, expect, it } from "vitest";
import { normalizeAppConfig } from "../src/config/index.js";
import {
  applyProjectPatch,
  applySettingsChange,
  changeSetInstructions,
  countChanges,
  createChangeSet,
  projectInstructions,
  serializeProject,
  validateProject,
  type PlannerProject,
} from "../src/model/index.js";
import { rebaseProject } from "../src/app/data/persistence.js";
import { draftEntries, reviewEntries } from "../src/app/data/review.js";
import { marksState } from "../src/app/marks/marks-state.js";
import { createPlannerStore, draftKey, type PersistenceAdapter } from "../src/app/state/store.js";
import { parsePatch } from "../src/zfb/local-store.js";

const NOTE = "## 目的\n\n- [ ] TODO";
const MARKS = [{ id: "check", color: "yellow", label: "要確認" }] as const;

const project = (extra: Partial<PlannerProject> = {}): PlannerProject => ({
  version: 2,
  name: "Shop",
  ...extra,
  root: { id: "home", title: "トップ", path: "/", children: [{ id: "news", title: "ニュース", path: "/news/" }] },
});

function makeStore(first: PlannerProject, { allowEdit = true, mode = "edit" as "edit" | "read" } = {}) {
  const store = createPlannerStore({
    environment: "published",
    config: normalizeAppConfig({ allowEdit }),
    icons: { family: "rounded", icons: {} },
    uiIcons: {},
    projects: [
      { file: "planner/a.json", project: first },
      { file: "planner/b.json", project: project({ name: "Other", body: "別のノート" }) },
    ],
  });
  store.viewMode.value = mode;
  return store;
}

describe("project note in the data", () => {
  it("accepts a string and rejects anything else", () => {
    expect(validateProject(project({ body: NOTE }))).toMatchObject({ pageCount: 2 });
    for (const body of [null, 1, ["x"], {}])
      expect(() => validateProject({ ...project(), body })).toThrow("プロジェクトの body は文字列で指定してください。");
  });

  it("is written right after the name and removed with null", () => {
    const base = { $schema: "./schema.json", ...project({ settings: {} }), extra: 1 } as PlannerProject;
    const noted = applyProjectPatch(base, { body: NOTE });
    expect(Object.keys(noted)).toEqual(["$schema", "version", "name", "body", "settings", "root", "extra"]);
    expect(noted.body).toBe(NOTE);
    expect(applyProjectPatch(noted, { body: "次" }).body).toBe("次");
    expect(serializeProject(applyProjectPatch(noted, { body: null }))).toBe(serializeProject(base));
    expect(base).not.toHaveProperty("body");
  });

  it("goes with settings and pages in one patch, and is left alone by a patch without it", () => {
    const next = applyProjectPatch(project(), { body: NOTE, settings: { allowUnknown: true }, pages: [{ id: "news", body: "x" }] });
    expect(Object.keys(next)).toEqual(["version", "name", "body", "settings", "root"]);
    expect(applyProjectPatch(next, { settings: null }).body).toBe(NOTE);
    expect(applySettingsChange(next, { allowUnknown: false }).body).toBe(NOTE);
  });

  it("is one change that holds only the changed fields", () => {
    const base = project({ settings: { allowUnknown: true } });
    const added = createChangeSet(base, { ...base, body: NOTE });
    expect(added.projectChanges).toEqual({ before: {}, after: { body: NOTE } });
    expect(countChanges(added)).toBe(1);
    expect(createChangeSet({ ...base, body: NOTE }, base).projectChanges).toEqual({ before: { body: NOTE }, after: {} });
    const both = createChangeSet(base, { ...base, body: NOTE, settings: {} });
    expect(both.projectChanges).toEqual({ before: { settings: { allowUnknown: true } }, after: { body: NOTE, settings: {} } });
    expect(countChanges(both)).toBe(1);
    expect(changeSetInstructions(added)).toContain("body（プロジェクトノート）");
    expect(projectInstructions(base)).toContain("トップレベルの body");
  });

  it("is accepted by the local API's patch parser as text or null", () => {
    expect(parsePatch({ body: "x" })).toEqual({ body: "x" });
    expect(parsePatch({ body: null })).toEqual({ body: null });
    for (const body of [1, {}, ["x"], true]) expect(() => parsePatch({ body })).toThrow();
    expect(() => parsePatch({})).toThrow("変更内容がありません。");
  });
});

describe("project note in the store", () => {
  it("commits in edit mode, or while an editor closes, but never when editing is not allowed", () => {
    const store = makeStore(project());
    const sent: unknown[] = [];
    store.setPersistence({ ...store.persistence, enqueue: (...args) => sent.push(args) } as PersistenceAdapter);
    expect(store.commitProjectNote(NOTE, { immediate: true })).toEqual({ ok: true });
    expect(sent).toEqual([["planner/a.json", { body: NOTE }, { immediate: true }]]);
    store.viewMode.value = "read";
    expect(store.commitProjectNote("x")).toMatchObject({ ok: false });
    expect(store.commitProjectNote("x", { flush: true })).toEqual({ ok: true });
    expect(makeStore(project(), { allowEdit: false }).commitProjectNote("x", { flush: true })).toMatchObject({ ok: false });
  });

  it("belongs to its project", () => {
    const store = makeStore(project({ body: NOTE }));
    store.switchProject("planner/b.json");
    expect(store.project.value.body).toBe("別のノート");
    store.commitProjectNote(null);
    expect(store.project.value).not.toHaveProperty("body");
    store.switchProject("planner/a.json");
    expect(store.project.value.body).toBe(NOTE);
  });

  it("survives settings, legend and mark undo", () => {
    const store = makeStore(project());
    const marks = marksState(store);
    marks.saveLegend([...MARKS], "legend");
    store.commitProjectNote(NOTE);
    store.commitSettings({ ...store.project.value.settings, allowUnknown: false });
    marks.undo();
    expect(store.project.value.settings?.marks).toBeUndefined();
    expect(store.project.value.body).toBe(NOTE);
  });
});

describe("project note in the review", () => {
  const settings = { marks: [...MARKS] };

  it("shows only the note when only the note changed, and keeps mark names readable", () => {
    const base = project({ settings });
    const next = applyProjectPatch(base, { body: NOTE, pages: [{ id: "news", marks: ["check"] }] });
    const [entry, page] = reviewEntries(createChangeSet(base, next), new Map(), new Map(), next.settings);
    expect(entry).toMatchObject({ id: null, title: "プロジェクト", path: "プロジェクト全体" });
    expect(entry.fields).toEqual([{ label: "ノート", before: "なし", after: NOTE.length + " 文字 · ## 目的" }]);
    expect(page.fields).toEqual([{ label: "マーク", before: "なし", after: "要確認" }]);
  });

  it("shows the note and the settings in one entry when both changed", () => {
    const base = project({ body: NOTE });
    const next = applyProjectPatch(base, { body: null, settings });
    const entries = reviewEntries(createChangeSet(base, next), new Map(), new Map(), next.settings);
    expect(entries.map((entry) => [entry.title, entry.fields.map((field) => field.label)])).toEqual([
      ["プロジェクト設定", ["ノート", "マーク定義"]],
    ]);
  });

  it("lists the draft first and drops it when the project is replaced", () => {
    const store = makeStore(project());
    store.setDraft("news", "ページ");
    store.setDraft("", "途中");
    expect(store.drafts.value.get(draftKey("planner/a.json", ""))).toBe("途中");
    expect(draftEntries(store)).toEqual([
      { id: "", title: "プロジェクト", path: "プロジェクト全体", length: 2 },
      { id: "news", title: "ニュース", path: "/news/", length: 3 },
    ]);
    rebaseProject(store, "planner/a.json", project());
    expect(draftEntries(store)).toEqual([]);
  });
});
