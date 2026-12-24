import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_LAYOUT, DOCK_SHORTCUTS, nextDock, normalizeLayout } from "../src/app/details/panel-layout.js";
import {
  draftsFromSettings,
  inputText,
  movedProp,
  parseInput,
  propertyType,
  settingsFromDrafts,
  strictConflicts,
  urlLabel,
  valueText,
  withoutProp,
  withProp,
} from "../src/app/details/property-format.js";
import { commitSettingsWithRemoval } from "../src/app/details/settings-commit.js";
import { filterIcons } from "../src/app/details/icon-picker.js";
import { normalizeAppConfig } from "../src/config/index.js";
import { findNode, type PlannerProject } from "../src/model/index.js";
import { createPlannerStore, type PersistenceAdapter } from "../src/app/state/store.js";
import { computed } from "@takazudo/zfb/zudo-react";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as PlannerProject;

describe("panel layout", () => {
  it("maps Alt+1..Alt+4 to float, right, bottom and minimized", () => {
    expect(DOCK_SHORTCUTS).toEqual(["float", "right", "bottom", "minimized"]);
  });
  it("validates stored layout field by field", () => {
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout("x")).toEqual(DEFAULT_LAYOUT);
    const l = normalizeLayout({ mode: "float", last: "bottom", float: { x: -200, y: 40, w: 500, h: 400 }, right: 410, bottom: 260 });
    expect(l).toEqual({ mode: "float", last: "bottom", float: { x: -200, y: 40, w: 500, h: 400 }, right: 410, bottom: 260 });
    const bad = normalizeLayout({
      mode: "sideways",
      last: "minimized",
      float: { x: "1", y: NaN, w: 10, h: Infinity },
      right: 5,
      bottom: -1,
    });
    expect(bad).toEqual(DEFAULT_LAYOUT);
  });
  it("restores a floating window when float is chosen again and leaves minimized for the last mode", () => {
    const float = { ...DEFAULT_LAYOUT, mode: "float" as const, last: "float" as const };
    expect(nextDock(float, "float", true)).toEqual({ kind: "restore" });
    expect(nextDock(float, "float", false)).toMatchObject({ kind: "set", layout: { mode: "float" } });
    const mini = nextDock({ ...DEFAULT_LAYOUT, last: "bottom", mode: "bottom" }, "minimized", true);
    expect(mini).toMatchObject({ kind: "set", layout: { mode: "minimized", last: "bottom" } });
    if (mini.kind !== "set") throw new Error();
    expect(nextDock(mini.layout, "minimized", true)).toMatchObject({ kind: "set", layout: { mode: "bottom" } });
    expect(nextDock(mini.layout, "right", true)).toMatchObject({ kind: "set", layout: { mode: "right", last: "right" } });
  });
});

describe("property display and input", () => {
  it("guesses types for undefined keys and formats values", () => {
    expect(propertyType(undefined, "https://example.org/")).toBe("url");
    expect(propertyType(undefined, "javascript:alert(1)")).toBe("text");
    expect(propertyType(undefined, ["a"])).toBe("json");
    expect(propertyType({ key: "a", type: "number" }, "x")).toBe("number");
    expect(urlLabel("https://example.org/")).toBe("example.org");
    expect(urlLabel("https://example.org/a/b/")).toBe("/a/b/");
    expect(valueText("boolean", true)).toBe("はい");
    expect(valueText("boolean", false)).toBe("いいえ");
    expect(valueText("text", "")).toBe("（空欄）");
    expect(valueText("json", { a: 1 })).toBe('{"a":1}');
    expect(inputText("json", ["x"], false)).toBe('[\n  "x"\n]');
    expect(inputText("number", 3, false)).toBe("3");
    expect(inputText("boolean", undefined, true)).toBe("true");
  });
  it("parses typed input with validation messages", () => {
    expect(parseInput("json", "[1,2]")).toEqual({ ok: true, value: [1, 2] });
    expect(parseInput("json", "[1,")).toMatchObject({ ok: false });
    expect(parseInput("number", " ")).toMatchObject({ ok: false, message: "数値を入力してください。" });
    expect(parseInput("number", "1.5")).toEqual({ ok: true, value: 1.5 });
    expect(parseInput("boolean", "false")).toEqual({ ok: true, value: false });
    expect(parseInput("url", "ftp://x")).toMatchObject({ ok: false });
    expect(parseInput("url", " https://x.org/ ")).toEqual({ ok: true, value: "https://x.org/" });
  });
  it("edits prop arrays without mutating them", () => {
    const props = [
      { key: "a", value: 1 },
      { key: "b", value: 2 },
      { key: "c", value: 3 },
    ];
    expect(withProp(props, -1, { key: "d", value: 4 }).map((p) => p.key)).toEqual(["a", "b", "c", "d"]);
    expect(withProp(props, 1, { key: "b", value: 9 })[1].value).toBe(9);
    expect(withoutProp(props, 0).map((p) => p.key)).toEqual(["b", "c"]);
    expect(movedProp(props, 0, -1).map((p) => p.key)).toEqual(["a", "b", "c"]);
    expect(movedProp(props, 0, 1).map((p) => p.key)).toEqual(["b", "a", "c"]);
    expect(movedProp(props, 2, -1).map((p) => p.key)).toEqual(["a", "c", "b"]);
    expect(props.map((p) => p.key)).toEqual(["a", "b", "c"]);
  });
});

describe("property definition manager", () => {
  const project = fixture("zzmod.json");
  it("round-trips settings and reports renames", () => {
    const rows = draftsFromSettings(project.settings);
    const same = settingsFromDrafts(project.settings, rows, project.settings?.allowUnknown !== false);
    expect(same).toMatchObject({ ok: true, renames: {} });
    if (!same.ok) throw new Error();
    expect(same.settings.properties).toEqual(project.settings?.properties);
    const renamed = settingsFromDrafts(
      project.settings,
      rows.map((r) => (r.key === "owner" ? { ...r, key: "assignee" } : r)),
      true,
    );
    expect(renamed).toMatchObject({ ok: true, renames: { owner: "assignee" } });
  });
  it("rejects empty keys, duplicates and select types without options", () => {
    const base = { key: "x", label: "", type: "text" as const, required: false, options: "" };
    expect(settingsFromDrafts({}, [{ ...base, key: " " }], true)).toEqual({ ok: false, message: "キーを入力してください。" });
    expect(settingsFromDrafts({}, [base, base], true)).toMatchObject({ ok: false });
    expect(settingsFromDrafts({}, [{ ...base, type: "select" }], true)).toMatchObject({ ok: false });
    expect(settingsFromDrafts({}, [{ ...base, type: "select", options: "a\n\n b \n" }], true)).toMatchObject({
      ok: true,
      settings: { properties: [{ key: "x", type: "select", options: ["a", "b"] }] },
    });
  });
  it("finds strict-mode leftovers after removing a definition, following renames", () => {
    const rows = draftsFromSettings(project.settings);
    const withoutStatus = settingsFromDrafts(
      project.settings,
      rows.filter((r) => r.key !== "status"),
      false,
    );
    if (!withoutStatus.ok) throw new Error(withoutStatus.message);
    const conflicts = strictConflicts(project, withoutStatus.settings, withoutStatus.renames);
    expect(conflicts.has("status")).toBe(true);
    const lenient = settingsFromDrafts(
      project.settings,
      rows.filter((r) => r.key !== "status"),
      true,
    );
    if (!lenient.ok) throw new Error();
    expect(strictConflicts(project, lenient.settings, lenient.renames).size).toBe(0);
  });
});

describe("commitSettingsWithRemoval", () => {
  const makeStore = () => {
    const writes: unknown[] = [];
    const persistence: PersistenceAdapter = {
      enqueue: (file, change) => writes.push({ file, change }),
      flush: async () => {},
      busy: computed(() => false),
    };
    const store = createPlannerStore({
      environment: "local",
      config: normalizeAppConfig({ localMode: "edit" }),
      icons: { family: "rounded", icons: {} },
      uiIcons: {},
      projects: [{ file: "planner/sitemap.json", project: fixture("zzmod.json") }],
    });
    store.setPersistence(persistence);
    return { store, writes };
  };

  it("removes leftover values and applies strict settings when asked", () => {
    const { store, writes } = makeStore();
    const rows = draftsFromSettings(store.project.value.settings).filter((r) => r.key !== "status");
    const draft = settingsFromDrafts(store.project.value.settings, rows, false);
    if (!draft.ok) throw new Error(draft.message);
    const keys = [...strictConflicts(store.project.value, draft.settings, draft.renames).keys()];
    expect(store.commitSettings(draft.settings, { renames: draft.renames })).toMatchObject({ ok: false });
    const before = store.project.value;
    expect(commitSettingsWithRemoval(store, draft.settings, draft.renames, keys)).toEqual({ ok: true });
    const after = store.project.value;
    expect(after.settings?.allowUnknown).toBe(false);
    expect(findNode(after.root, "products")?.props?.some((p) => p.key === "status")).toBe(false);
    expect(findNode(before.root, "products")?.props?.some((p) => p.key === "status")).toBe(true);
    expect(writes).toHaveLength(1);
    const [write] = writes as { change: { settings?: { allowUnknown?: boolean }; pages?: { id: string }[] } }[];
    expect(write.change.settings?.allowUnknown).toBe(false);
    expect(write.change.pages?.map((page) => page.id)).toContain("products");
  });

  it("removes a page icon field entirely with icon: null (アイコンなし)", () => {
    const { store } = makeStore();
    expect(findNode(store.project.value.root, "products")?.icon).toBe("package");
    expect(store.commitPage({ id: "products", icon: null }, { immediate: true })).toEqual({ ok: true });
    expect(Object.hasOwn(findNode(store.project.value.root, "products")!, "icon")).toBe(false);
  });

  it("leaves data untouched when the final result would be invalid", () => {
    const { store, writes } = makeStore();
    const rows = draftsFromSettings(store.project.value.settings).map((r) => (r.key === "owner" ? { ...r, required: true } : r));
    const draft = settingsFromDrafts(
      store.project.value.settings,
      rows.filter((r) => r.key !== "status"),
      false,
    );
    if (!draft.ok) throw new Error();
    const before = store.project.value;
    const result = commitSettingsWithRemoval(store, draft.settings, draft.renames, ["status"]);
    expect(result.ok).toBe(false);
    expect(store.project.value).toBe(before);
    expect(writes).toHaveLength(0);
  });
});

describe("icon search", () => {
  const icons = {
    home: { label: "ホーム", terms: "home house", svg: "" },
    package: { label: "パッケージ", terms: "package box", svg: "" },
  };
  it("matches id, Japanese label and English terms", () => {
    expect(filterIcons(icons, "").map((i) => i.id)).toEqual(["home", "package"]);
    expect(filterIcons(icons, "ホーム").map((i) => i.id)).toEqual(["home"]);
    expect(filterIcons(icons, "BOX").map((i) => i.id)).toEqual(["package"]);
    expect(filterIcons(icons, "pack").map((i) => i.id)).toEqual(["package"]);
    expect(filterIcons(icons, "zzz")).toEqual([]);
  });
});
