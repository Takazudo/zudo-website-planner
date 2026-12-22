import { describe, expect, it } from "vitest";
import { rebaseProject } from "../src/app/data/persistence.js";
import { autoCamera, computeLayout, fitCamera, viewportFor, type LayoutTree } from "../src/app/map/layout.js";
import { mapState } from "../src/app/map/map-state.js";
import { marksState } from "../src/app/marks/marks-state.js";
import { createPlannerStore } from "../src/app/state/store.js";
import { treeState } from "../src/app/tree/tree-state.js";
import { normalizeAppConfig } from "../src/config/index.js";
import type { PlannerNode, PlannerProject } from "../src/model/index.js";

const FILE = "planner/sitemap.json";
const OTHER = "planner/other.json";

const page = (id: string, extra: Partial<PlannerNode> = {}): PlannerNode => ({ id, title: "Page " + id, path: "/" + id + "/", ...extra });
/** home > s0..s3 > sN-a, sN-b (> sN-b-x), with a collection under s1 and s2. */
const project = (): PlannerProject => ({
  version: 2,
  name: "test",
  settings: { marks: [{ id: "check", color: "yellow", label: "Check" }] },
  root: page("home", {
    path: "/",
    children: [0, 1, 2, 3].map((n) =>
      page("s" + n, {
        children: [page(`s${n}-a`, { marks: ["check"] }), page(`s${n}-b`, { children: [page(`s${n}-b-x`)] })],
        ...(n === 1 || n === 2 ? { collections: [{ id: "posts" + n, title: "Posts", pages: [page("p" + n, { marks: ["check"] })] }] } : {}),
      }),
    ),
  }),
});

function setup() {
  const store = createPlannerStore({
    environment: "published",
    config: normalizeAppConfig({}),
    icons: { family: "rounded", icons: {} },
    uiIcons: {},
    projects: [
      { file: FILE, project: project() },
      { file: OTHER, project: { version: 2, name: "other", root: page("other-home", { children: [page("s1")] }) } },
    ],
  });
  store.viewMode.value = "edit";
  return { store, tree: treeState(store), map: mapState(store), marks: marksState(store) };
}
const drawn = (map: ReturnType<typeof mapState>) => map.visible.value.entries.map((entry) => entry.id);

describe("a narrowed map", () => {
  it("draws the branch as a root of its own, with its first level open", () => {
    const { tree, map } = setup();
    tree.setScope("s1");
    expect(drawn(map)).toEqual(["s1", "s1-a", "s1-b", "s1-b-x", "posts1"]);
    expect(map.visible.value.entries[0]).toMatchObject({ parentId: null, depth: 0 });
  });

  it("does not change the project or the selection", () => {
    const { store, tree } = setup();
    const before = JSON.stringify(store.project.value);
    tree.setScope("s1");
    expect(JSON.stringify(store.project.value)).toBe(before);
    expect(store.changeCount.value).toBe(0);
    expect(store.selectedId.value).toBe("home");
  });

  it("keeps the folds of the whole map and of each branch apart", () => {
    const { tree, map } = setup();
    map.setClosed(new Set(["s0", "s3"]));
    const whole = drawn(map);
    tree.setScope("s1");
    map.setClosed(new Set(["s1-b"]));
    tree.setScope("s2");
    expect(map.closed.value.size).toBe(0);
    tree.setScope(null);
    expect(drawn(map)).toEqual(whole);
    tree.setScope("s1");
    expect([...map.closed.value]).toEqual(["s1-b"]);
  });

  it("shares spread collections between views", () => {
    const { tree, map } = setup();
    map.setSpread(new Set(["posts1", "posts2"]));
    tree.setScope("s1");
    expect(map.drawn.value.has("p1")).toBe(true);
    expect(map.drawn.value.has("p2")).toBe(false);
    expect(map.spread.value.has("posts2")).toBe(true);
  });

  it("shows the whole map, with its own folds, when the branch is gone", () => {
    const { store, tree, map } = setup();
    map.setClosed(new Set(["s0"]));
    const key = map.viewKey.value;
    tree.setScope("s1");
    expect(map.viewKey.value).not.toBe(key);
    const next = project();
    next.root.children = next.root.children!.filter(({ id }) => id !== "s1");
    store.replaceProject(FILE, next);
    expect(tree.narrowed.value).toBe(false);
    expect(map.viewKey.value).toBe(key);
    expect([...map.closed.value]).toEqual(["s0"]);
    expect(drawn(map)[0]).toBe("home");
  });

  it("widens in the same step as a selection outside the branch", () => {
    const { store, tree, map } = setup();
    tree.setScope("s1-b");
    store.select("s1-b-x");
    expect(tree.scope.value).toBe("s1-b");
    store.select("s1-a");
    expect(tree.scope.value).toBe("s1");
    expect(map.visible.value.tree.id).toBe("s1");
    store.selectMany(["s2", "s3"]);
    expect(tree.scope.value).toBeNull();
  });

  it("stays narrowed when a page is taken out of the selection", () => {
    const { store, tree, marks } = setup();
    store.selectMany(["s3", "s1-a"]);
    store.selectMany(["s3", "s1-a"], "s1-a");
    tree.setScope("s1");
    marks.pick("s1-a", { shiftKey: true, metaKey: false, ctrlKey: false });
    expect([...store.selection.value]).toEqual(["s3"]);
    expect(tree.scope.value).toBe("s1");
  });

  it("stays narrowed when the same page is selected again", () => {
    const { store, tree } = setup();
    tree.setScope("s1");
    store.select("home");
    expect(tree.scope.value).toBe("s1");
  });

  it.each(["import", "reload"])("widens when an %s removes the selected page", (kind) => {
    const { store, tree } = setup();
    store.select("s1-a");
    tree.setScope("s1");
    const next = project();
    next.root.children![1]!.children!.shift();
    if (kind === "import") store.replaceProject(FILE, next);
    else rebaseProject(store, FILE, next);
    expect(store.selectedId.value).toBe("home");
    expect(tree.scope.value).toBeNull();
  });

  it("is kept per project", () => {
    const { store, tree, map } = setup();
    tree.setScope("s1");
    store.switchProject(OTHER);
    expect(tree.narrowed.value).toBe(false);
    expect(drawn(map)).toEqual(["other-home", "s1"]);
    store.switchProject(FILE);
    expect(tree.scope.value).toBe("s1");
    expect(drawn(map)[0]).toBe("s1");
  });
});

describe("marks in a narrowed map", () => {
  it("counts matches inside the branch and says how many are outside", () => {
    const { store, tree, marks } = setup();
    marks.toggleHighlight("check");
    expect(marks.matches.value).toHaveLength(6);
    expect(marks.outsideMatches.value).toBe(0);
    tree.setScope("s1");
    expect(marks.matches.value).toEqual(["s1-a", "p1"]);
    expect(marks.outsideMatches.value).toBe(4);
    expect(marks.countOf("check")).toBe(6);
    store.selectMany(marks.matches.value);
    expect(tree.scope.value).toBe("s1");
  });
});

describe("autoCamera for a narrowed horizontal map", () => {
  const tall: LayoutTree = { id: "root", children: Array.from({ length: 140 }, (_, i) => ({ id: "c" + i, children: [] })) };
  const small: LayoutTree = { id: "root", children: tall.children.slice(0, 5) };
  const layout = (tree: LayoutTree) => {
    const sizes = new Map([tree, ...tree.children].map(({ id }) => [id, { w: 190, h: 67 }]));
    return computeLayout(tree, sizes, { orientation: "horizontal", narrow: false });
  };
  const view = viewportFor(1000, 800, false);

  it("starts a tall branch at its root in a readable size", () => {
    const geometry = layout(tall);
    const camera = autoCamera(geometry, view, "root", { narrowScreen: false, readable: true });
    const root = geometry.nodes.get("root")!;
    expect(camera.scale).toBe(0.6);
    expect(root.x * camera.scale + camera.x).toBeCloseTo(32);
    expect(root.mid * camera.scale + camera.y).toBeCloseTo(view.cy);
  });
  it("fits the whole map and branches that stay readable", () => {
    expect(autoCamera(layout(tall), view, "root", { narrowScreen: false })).toEqual(fitCamera(layout(tall).box, view));
    expect(autoCamera(layout(small), view, "root", { narrowScreen: false, readable: true })).toEqual(fitCamera(layout(small).box, view));
  });
  it("reserves a row below the toolbar", () => {
    const row = viewportFor(390, 700, true, 44);
    const plain = viewportFor(390, 700, true);
    expect(row.top - plain.top).toBe(44);
    expect(row.cy - plain.cy).toBe(22);
  });
});
