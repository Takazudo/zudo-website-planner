import { describe, expect, it } from "vitest";
import {
  branchIds,
  clampNodeWidth,
  collectionIds,
  initialClosed,
  MAP_VIEW_DEFAULTS,
  nodeName,
  normalizeMapView,
  relativePath,
  spreadColumns,
  SPREAD_MEMBER_LIMIT,
  visibleMap,
} from "../src/app/map/map-state.js";
import type { PlannerNode } from "../src/model/index.js";

const leaf = (id: string, extra: Partial<PlannerNode> = {}): PlannerNode => ({
  id,
  title: id.toUpperCase(),
  path: "/" + id + "/",
  ...extra,
});
const big: PlannerNode = {
  id: "home",
  title: "Home",
  path: "/",
  children: Array.from({ length: 4 }, (_, i) => ({
    ...leaf("s" + i),
    children: [leaf("s" + i + "a"), leaf("s" + i + "b"), { ...leaf("s" + i + "c"), children: [leaf("s" + i + "cx")] }],
  })),
};

describe("normalizeMapView", () => {
  it("falls back to defaults for invalid input", () => {
    expect(normalizeMapView(undefined)).toEqual(MAP_VIEW_DEFAULTS);
    expect(normalizeMapView("x")).toEqual(MAP_VIEW_DEFAULTS);
    expect(normalizeMapView([1])).toEqual(MAP_VIEW_DEFAULTS);
    expect(normalizeMapView({ mode: "huge", width: "300", full: 1, paths: null })).toEqual(MAP_VIEW_DEFAULTS);
  });
  it("keeps valid fields and clamps the width to the slider", () => {
    expect(normalizeMapView({ mode: "auto", width: 233, full: true, paths: false })).toEqual({
      mode: "auto",
      width: 230,
      full: true,
      paths: false,
      markNames: false,
    });
    expect(normalizeMapView({ markNames: true }).markNames).toBe(true);
    expect(clampNodeWidth(10)).toBe(140);
    expect(clampNodeWidth(9999)).toBe(360);
    expect(clampNodeWidth(Number.NaN)).toBe(190);
  });
});

describe("map helpers", () => {
  it("names nodes by the display setting", () => {
    const node = leaf("x", { title: "Long formal title", label: "Short" });
    expect(nodeName(node, false)).toBe("Short");
    expect(nodeName(node, true)).toBe("Long formal title");
    expect(nodeName(leaf("y", { label: "  " }), false)).toBe("Y");
  });
  it("shows the last path segment for children", () => {
    expect(relativePath("/", true)).toBe("/");
    expect(relativePath("/products/oxi-one/", false)).toBe("/oxi-one/");
    expect(relativePath("/a/b", false)).toBe("/b");
  });
  it("opens small projects completely and keeps the selection path open in large ones", () => {
    expect(initialClosed({ ...leaf("r"), children: [{ ...leaf("a"), children: [leaf("b")] }] }, "r").size).toBe(0);
    const closed = initialClosed(big, "s2cx");
    expect(closed.has("s2")).toBe(false);
    expect(closed.has("s2c")).toBe(false);
    expect(closed.has("s1")).toBe(true);
    expect(closed.has("home")).toBe(false);
  });
  it("lists visible nodes for a fold state", () => {
    const { entries, tree } = visibleMap(big, new Set(["s0", "s1", "s2", "s3"]));
    expect(entries.map((e) => e.id)).toEqual(["home", "s0", "s1", "s2", "s3"]);
    expect(entries[1]).toMatchObject({ branch: true, open: false, depth: 1, parentId: "home" });
    expect(tree.children.every((c) => c.children.length === 0)).toBe(true);
    expect(branchIds(big)).toEqual(["s0", "s0c", "s1", "s1c", "s2", "s2c", "s3", "s3c"]);
  });
});

describe("collection spread", () => {
  const members = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => leaf(prefix + i));
  const site: PlannerNode = {
    ...leaf("home"),
    path: "/",
    children: [
      { ...leaf("notes"), children: [leaf("guide")], collections: [{ id: "articles", title: "Articles", pages: members("a", 3) }] },
      { ...leaf("trips"), collections: [{ id: "drafts", title: "Drafts", pages: [] }] },
    ],
  };

  it("lists every collection, folded branches included", () => {
    expect(collectionIds(site)).toEqual(["articles", "drafts"]);
  });

  it("marks only spread collections open and keeps them one layout node", () => {
    const { entries, tree } = visibleMap(site, new Set(), new Set(["articles"]));
    const byId = new Map(entries.map((e) => [e.id, e]));
    expect(byId.get("articles")).toMatchObject({ kind: "collection", open: true });
    expect(byId.get("drafts")).toMatchObject({ kind: "collection", open: false });
    expect(entries.some((e) => e.id.startsWith("a") && e.id !== "articles")).toBe(false);
    expect(tree.children[0].children).toEqual([
      { id: "guide", children: [] },
      { id: "articles", children: [] },
    ]);
  });

  it("is separate from the folds: folding a branch hides a spread collection, unfolding keeps it spread", () => {
    const spread = new Set(["articles"]);
    expect(visibleMap(site, new Set(["notes"]), spread).entries.some((e) => e.id === "articles")).toBe(false);
    expect(visibleMap(site, new Set(), spread).entries.find((e) => e.id === "articles")).toMatchObject({ open: true });
    expect(visibleMap(site, new Set()).entries.find((e) => e.id === "articles")).toMatchObject({ open: false });
  });

  it("sizes the tile grid by orientation and screen", () => {
    expect(spreadColumns(1, "horizontal", false)).toBe(1);
    expect(spreadColumns(14, "horizontal", false)).toBe(3);
    expect(spreadColumns(1500, "horizontal", false)).toBe(8);
    expect(spreadColumns(1500, "vertical", false)).toBe(3);
    expect(spreadColumns(1500, "vertical", true)).toBe(2);
    expect(spreadColumns(1, "vertical", true)).toBe(1);
    expect(SPREAD_MEMBER_LIMIT).toBe(200);
  });
});
