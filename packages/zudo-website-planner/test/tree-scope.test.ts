import { describe, expect, it } from "vitest";
import {
  broaderScope,
  initialTreeClosed,
  nodeTrail,
  scopeForSelection,
  scopeRoot,
  searchTree,
  TREE_OPEN_ALL_LIMIT,
  treeBranchIds,
} from "../src/app/tree/tree-state.js";
import type { PlannerNode } from "../src/model/index.js";

const root: PlannerNode = {
  id: "home",
  title: "トップページ",
  path: "/",
  children: [
    {
      id: "products",
      title: "商品一覧",
      path: "/products/",
      children: [
        {
          id: "synths",
          title: "シンセ",
          path: "/products/synths/",
          children: [{ id: "coral", title: "OXI Coral", path: "/products/synths/coral/" }],
        },
        { id: "cables", title: "ケーブル", path: "/products/cables/" },
      ],
    },
    {
      id: "guides",
      title: "ガイド",
      path: "/guides/",
      children: [{ id: "ep1", title: "Coral EP.1", path: "/guides/ep1/" }],
    },
  ],
};

describe("nodeTrail", () => {
  it("lists the chain from the root to the page", () => {
    expect(nodeTrail(root, "coral")?.map((n) => n.id)).toEqual(["home", "products", "synths", "coral"]);
    expect(nodeTrail(root, "home")?.map((n) => n.id)).toEqual(["home"]);
    expect(nodeTrail(root, "missing")).toBeNull();
  });
});

describe("scopeRoot", () => {
  it("returns the scoped branch as the visible root", () => {
    expect(scopeRoot(root, "synths").id).toBe("synths");
    expect(scopeRoot(root, null).id).toBe("home");
  });
  it("falls back to the whole tree when the scoped page is gone", () => {
    expect(scopeRoot(root, "deleted").id).toBe("home");
  });
});

describe("broaderScope", () => {
  it("moves up one level at a time and ends at the whole tree", () => {
    expect(broaderScope(root, "synths")).toBe("products");
    expect(broaderScope(root, "products")).toBeNull();
    expect(broaderScope(root, null)).toBeNull();
    expect(broaderScope(root, "deleted")).toBeNull();
  });
});

describe("scopeForSelection", () => {
  it("keeps the scope when the selection is inside it", () => {
    expect(scopeForSelection(root, "synths", "coral")).toBe("synths");
    expect(scopeForSelection(root, "synths", "synths")).toBe("synths");
    expect(scopeForSelection(root, null, "coral")).toBeNull();
  });
  it("broadens to the nearest ancestor that contains the selection", () => {
    expect(scopeForSelection(root, "synths", "cables")).toBe("products");
    expect(scopeForSelection(root, "synths", "products")).toBe("products");
    expect(scopeForSelection(root, "synths", "ep1")).toBeNull();
    expect(scopeForSelection(root, "synths", "home")).toBeNull();
  });
  it("falls back to the whole tree when the scope is gone and keeps it for an unknown selection", () => {
    expect(scopeForSelection(root, "deleted", "coral")).toBeNull();
    expect(scopeForSelection(root, "synths", "missing")).toBe("synths");
  });
});

describe("helpers inside a scope", () => {
  it("lists only the branches below the scope root", () => {
    expect(treeBranchIds(scopeRoot(root, "products"))).toEqual(["synths"]);
    expect(treeBranchIds(scopeRoot(root, null))).toEqual(["products", "synths", "guides"]);
  });
  it("searches only inside the scope", () => {
    expect(searchTree(scopeRoot(root, "products"), "coral").map((m) => m.node.id)).toEqual(["coral"]);
    expect(searchTree(scopeRoot(root, null), "coral").map((m) => m.node.id)).toEqual(["coral", "ep1"]);
  });
});

describe("initialTreeClosed", () => {
  it("opens small projects completely", () => {
    expect(initialTreeClosed(root)).toEqual(new Set());
  });

  it("folds large projects to the first level", () => {
    const big: PlannerNode = {
      id: "home",
      title: "Home",
      path: "/",
      children: [
        {
          id: "products",
          title: "Products",
          path: "/products/",
          children: Array.from({ length: TREE_OPEN_ALL_LIMIT }, (_, i) => ({ id: `p${i}`, title: `P${i}`, path: `/products/p${i}/` })),
        },
        { id: "about", title: "About", path: "/about/" },
      ],
    };
    expect(initialTreeClosed(big)).toEqual(new Set(["products"]));
  });
});
