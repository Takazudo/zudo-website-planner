import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COMMAND_GROUPS,
  commandState,
  RECENT_COMMANDS_KEY,
  recentCommands,
  rememberCommand,
  type PaletteItem,
} from "../src/app/commands/command-state.js";
import { matchItems, moveIndex } from "../src/app/commands/match.js";
import { NEEDS_EDIT_MODE, PAGE_LIST_LIMIT, plannerCommands } from "../src/app/commands/planner-commands.js";
import { marksState } from "../src/app/marks/marks-state.js";
import { STORAGE_PREFIX } from "../src/app/state/storage.js";
import { createPlannerStore } from "../src/app/state/store.js";
import { treeState } from "../src/app/tree/tree-state.js";
import { isPaletteKey } from "../src/app/ui/shortcuts.js";
import { normalizeAppConfig } from "../src/config/index.js";
import type { PlannerProject } from "../src/model/index.js";

const names = (items: readonly { name: string }[]) => items.map(({ name }) => name);
const page = (id: string, extra: object = {}) => ({ id, title: "Page " + id, path: "/" + id + "/", ...extra });
const project = (name: string, extra: object = {}): PlannerProject =>
  ({
    version: 2,
    name,
    root: {
      ...page("home"),
      path: "/",
      children: [page("a", { children: [page("a1", { label: "短い名" })] }), page("b")],
      collections: [{ id: "posts", title: "Posts", pages: [page("p1")] }],
    },
    ...extra,
  }) as PlannerProject;

function makeStore(options: { allowEdit?: boolean; projects?: PlannerProject[] } = {}) {
  const { allowEdit = true, projects = [project("One"), project("Two")] } = options;
  return createPlannerStore({
    environment: "published",
    config: normalizeAppConfig({ allowEdit }),
    icons: { family: "rounded", icons: {} },
    uiIcons: {},
    projects: projects.map((current, index) => ({ file: `planner/${index}.json`, project: current })),
    session: null,
  });
}
const commandOf = (store: ReturnType<typeof makeStore>, id: string) => plannerCommands(store).find((command) => command.id === id);

afterEach(() => vi.unstubAllGlobals());

describe("matching", () => {
  const items = [
    { name: "テーマ: ダーク", group: "表示", keywords: "theme dark" },
    { name: "マップをすべて展開", group: "マップ", keywords: "expand all" },
    { name: "全体を表示", group: "マップ", keywords: "fit map" },
    { name: "表示", group: "その他" },
    { name: "Map (full)", group: "その他" },
  ];

  it("finds names, groups and keywords, ignoring case and width", () => {
    expect(names(matchItems(items, "DARK"))).toEqual(["テーマ: ダーク"]);
    expect(names(matchItems(items, "ｆｉｔ"))).toEqual(["全体を表示"]);
    expect(names(matchItems(items, "ﾃｰﾏ"))).toEqual(["テーマ: ダーク"]);
    expect(matchItems(items, "nothing")).toEqual([]);
  });

  it("needs every word, split on half-width and full-width spaces", () => {
    expect(names(matchItems(items, "マップ　展開"))).toEqual(["マップをすべて展開"]);
    expect(names(matchItems(items, "マップ dark"))).toEqual([]);
  });

  it("puts the exact name first, then its start, its inside and the rest", () => {
    expect(names(matchItems(items, "表示"))).toEqual(["表示", "全体を表示", "テーマ: ダーク"]);
    expect(names(matchItems(items, "map"))).toEqual(["Map (full)", "全体を表示"]);
    expect(matchItems(items, "  ")).toEqual(items);
  });
});

it("moves through a list that wraps around", () => {
  expect(moveIndex(3, 2, "next")).toBe(0);
  expect(moveIndex(3, 0, "prev")).toBe(2);
  expect(moveIndex(3, -1, "next")).toBe(0);
  expect(moveIndex(3, -1, "prev")).toBe(2);
  expect(moveIndex(3, 1, "first")).toBe(0);
  expect(moveIndex(3, 1, "last")).toBe(2);
  expect(moveIndex(0, -1, "next")).toBe(-1);
});

it("opens with ⌘K on Apple systems and with Ctrl+K elsewhere", () => {
  const press = (keys: object, apple: boolean) =>
    isPaletteKey({ key: "k", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...keys }, apple);
  expect(press({ metaKey: true }, true)).toBe(true);
  expect(press({ ctrlKey: true }, true)).toBe(false);
  expect(press({ ctrlKey: true }, false)).toBe(true);
  expect(press({ ctrlKey: true, key: "K" }, false)).toBe(true);
  expect(press({ metaKey: true }, false)).toBe(false);
  expect(press({ ctrlKey: true, shiftKey: true }, false)).toBe(false);
  expect(press({ ctrlKey: true, key: "j" }, false)).toBe(false);
  expect(press({}, false)).toBe(false);
});

describe("recent commands", () => {
  const stub = (initial: Record<string, string> = {}) => {
    const data = new Map(Object.entries(initial));
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    });
  };
  const commands = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id }));
  const ids = () => recentCommands(commands).map(({ id }) => id);

  it("keeps the last five, newest first and without repeats", () => {
    stub();
    ["a", "b", "c", "d", "e", "f", "c"].forEach(rememberCommand);
    expect(ids()).toEqual(["c", "f", "e", "d", "b"]);
  });

  it("leaves out unknown ids and survives broken storage", () => {
    stub({ [STORAGE_PREFIX + RECENT_COMMANDS_KEY]: JSON.stringify(["gone", 3, "b", "b", null]) });
    expect(ids()).toEqual(["b"]);
    stub({ [STORAGE_PREFIX + RECENT_COMMANDS_KEY]: "{" });
    expect(ids()).toEqual([]);
  });
});

describe("the registry", () => {
  it("lists every id once and keeps the palette order whatever the order of registration", () => {
    const all = COMMAND_GROUPS.flatMap(({ ids }) => ids as readonly string[]);
    expect(new Set(all).size).toBe(all.length);

    const state = commandState(makeStore());
    const remove = state.register(() => [{ id: "open.about", name: "About" }]);
    state.register(() => [
      { id: "map.fit", name: "Fit" },
      { id: "go.page", name: "Page" },
    ]);
    expect(state.list().map(({ id, group }) => [id, group])).toEqual([
      ["go.page", "移動"],
      ["map.fit", "マップ"],
      ["open.about", "開く"],
    ]);
    remove();
    expect(state.list().map(({ id }) => id)).toEqual(["go.page", "map.fit"]);
  });
});

describe("commands on shared state", () => {
  it("leaves editing out when it is not allowed and dims it while reading", () => {
    const locked = plannerCommands(makeStore({ allowEdit: false })).map(({ id }) => id);
    expect(locked.filter((id) => id.startsWith("edit.") || id === "open.fields")).toEqual([]);

    const store = makeStore();
    store.viewMode.value = "read";
    for (const id of ["edit.box", "edit.mark", "edit.clear", "edit.undo", "edit.redo", "open.fields"])
      expect(commandOf(store, id)?.disabledReason, id).toBe(NEEDS_EDIT_MODE);
    commandOf(store, "edit.edit-mode")!.run!();
    expect(store.canEdit.value).toBe(true);
    expect(commandOf(store, "edit.box")?.disabledReason).toBeUndefined();
  });

  it("offers the project list only with two or more projects, and asks before leaving a draft", () => {
    expect(commandOf(makeStore({ projects: [project("One")] }), "go.project")).toBeUndefined();

    const store = makeStore();
    const other = () => commandOf(store, "go.project")!.children!().search("two").items[0]!;
    store.drafts.value = new Map([["draft", "text"]]);
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    other().run!();
    expect(store.activeFile.value).toBe("planner/0.json");
    confirm.mockReturnValue(true);
    other().run!();
    expect(store.activeFile.value).toBe("planner/1.json");
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(other().disabledReason).toBeTruthy();
  });

  it("searches pages, members and collections of the whole project while it is narrowed", () => {
    const store = makeStore();
    treeState(store).setScope("a");
    const list = commandOf(store, "go.page")!.children!();
    const found = (query: string) => list.search(query).items.map(({ id, detail }) => [id, detail]);
    expect(found("/b/")).toEqual([["b", "/b/"]]);
    expect(found("短い")).toEqual([["a1", "/a1/"]]);
    expect(found("posts")).toEqual([["posts", "コレクション"]]);
    expect(list.search("").items.length).toBeGreaterThanOrEqual(5);
    list.search("/b/").items[0]!.run!();
    expect(store.selectedId.value).toBe("b");
    expect(treeState(store).narrowed.value).toBe(false);
  });

  it("lists at most fifty pages and counts the others", () => {
    const children = Array.from({ length: PAGE_LIST_LIMIT + 9 }, (_, index) => page("n" + index));
    const store = makeStore({ projects: [{ version: 2, name: "Big", root: { ...page("home"), children } } as PlannerProject] });
    const result = commandOf(store, "go.page")!.children!().search("/n");
    expect(result.items).toHaveLength(PAGE_LIST_LIMIT);
    expect(result.more).toBe(9);
  });

  it("marks the selected pages, and undo follows", () => {
    const store = makeStore({ projects: [project("One", { settings: { marks: [{ id: "m", color: "red", label: "要確認" }] } })] });
    store.viewMode.value = "edit";
    store.select("b");
    const mark = (): PaletteItem => commandOf(store, "edit.mark")!.children!().search("").items[0]!;
    expect(mark().name).toBe("要確認を付ける");
    expect(commandOf(store, "edit.undo")?.disabledReason).toBeTruthy();
    mark().run!();
    expect(
      marksState(store)
        .marksOf("b")
        .map(({ id }) => id),
    ).toEqual(["m"]);
    expect(mark().name).toBe("要確認を外す");
    expect(commandOf(store, "edit.undo")?.disabledReason).toBeUndefined();
    commandOf(store, "edit.undo")!.run!();
    expect(marksState(store).marksOf("b")).toEqual([]);
    expect(commandOf(store, "edit.redo")?.disabledReason).toBeUndefined();

    treeState(store).setScope("a");
    expect(commandOf(store, "edit.mark")?.disabledReason).toContain("絞り込み");
  });
});
