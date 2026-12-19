import { describe, expect, it } from "vitest";
import { highlight, searchTree, treeBranchIds } from "../src/app/tree/tree-state.js";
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
      children: [{ id: "coral", title: "OXI Instruments: OXI Coral", label: "OXI Coral", path: "/products/oxi-coral-intro/" }],
    },
    { id: "guides", title: "OXI Coral 解説 EP.1", label: "Coral EP.1", path: "/guides/ep1/" },
  ],
};

describe("searchTree", () => {
  it("matches title, label and path case-insensitively in tree order", () => {
    expect(searchTree(root, "coral").map((m) => m.node.id)).toEqual(["coral", "guides"]);
    expect(searchTree(root, "PRODUCTS").map((m) => m.node.id)).toEqual(["products", "coral"]);
    expect(searchTree(root, "商品").map((m) => m.node.id)).toEqual(["products"]);
    expect(searchTree(root, "  ")).toEqual([]);
    expect(searchTree(root, "nothing")).toEqual([]);
  });
  it("reports which fields matched", () => {
    const [match] = searchTree(root, "intro");
    expect(match).toMatchObject({ titleMatch: false, labelMatch: false, pathMatch: true, depth: 2 });
  });
});

describe("highlight", () => {
  it("splits every occurrence", () => {
    expect(highlight("OXI Coral oxi", "oxi")).toEqual([
      { text: "OXI", match: true },
      { text: " Coral ", match: false },
      { text: "oxi", match: true },
    ]);
    expect(highlight("abc", "")).toEqual([{ text: "abc", match: false }]);
    expect(highlight("abc", "z")).toEqual([{ text: "abc", match: false }]);
  });
});

it("lists branches below the root", () => {
  expect(treeBranchIds(root)).toEqual(["products"]);
});
