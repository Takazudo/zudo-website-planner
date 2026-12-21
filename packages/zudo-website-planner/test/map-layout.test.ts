import { describe, expect, it } from "vitest";
import {
  activePath,
  anchorCamera,
  computeLayout,
  fitCamera,
  minimapViewport,
  pinchCamera,
  revealCamera,
  viewportFor,
  zoomCamera,
  type LayoutTree,
  type MapGeometry,
  type Size,
} from "../src/app/map/layout.js";

const tree: LayoutTree = {
  id: "home",
  children: [
    {
      id: "a",
      children: [
        { id: "a1", children: [] },
        { id: "a2", children: [] },
      ],
    },
    { id: "b", children: [] },
    { id: "c", children: [{ id: "c1", children: [{ id: "c11", children: [] }] }] },
  ],
};
const ids = ["home", "a", "a1", "a2", "b", "c", "c1", "c11"];

function sizes(pick: (id: string, i: number) => Size): Map<string, Size> {
  return new Map(ids.map((id, i) => [id, pick(id, i)]));
}

function overlaps(g: MapGeometry): string[] {
  const list = [...g.nodes.values()];
  const out: string[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push(a.id + "/" + b.id);
    }
  return out;
}

function onEdge(p: { x: number; y: number }, n: { x: number; y: number; w: number; h: number }) {
  const inside = p.x >= n.x - 1 && p.x <= n.x + n.w + 1 && p.y >= n.y - 1 && p.y <= n.y + n.h + 1;
  const edge = [p.x - n.x, p.x - n.x - n.w, p.y - n.y, p.y - n.y - n.h].some((d) => Math.abs(d) <= 1);
  return inside && edge;
}

const variants: [string, (id: string, i: number) => Size][] = [
  ["uniform", () => ({ w: 190, h: 67 })],
  ["varied", (_id, i) => ({ w: 140 + ((i * 53) % 220), h: 67 + ((i * 29) % 60) })],
  ["tall", (_id, i) => ({ w: 190, h: i % 2 ? 108 : 67 })],
];

describe("computeLayout", () => {
  for (const orientation of ["horizontal", "vertical"] as const) {
    for (const narrow of [false, true]) {
      for (const [name, pick] of variants) {
        it(`${orientation}${narrow ? " narrow" : ""} ${name}: no overlaps, connectors on edges`, () => {
          const g = computeLayout(tree, sizes(pick), { orientation, narrow });
          expect(g.nodes.size).toBe(ids.length);
          expect(overlaps(g)).toEqual([]);
          expect(g.connectors).toHaveLength(ids.length - 1);
          for (const c of g.connectors) {
            expect(onEdge(c.from, g.nodes.get(c.parentId)!)).toBe(true);
            expect(onEdge(c.to, g.nodes.get(c.id)!)).toBe(true);
            expect(c.d.startsWith(`M${Math.round(c.from.x * 100) / 100} ${Math.round(c.from.y * 100) / 100}`)).toBe(true);
          }
          for (const n of g.nodes.values()) {
            expect(n.x).toBeGreaterThanOrEqual(-0.01);
            expect(n.y).toBeGreaterThanOrEqual(-0.01);
            expect(n.x + n.w).toBeLessThanOrEqual(g.box.w + 0.01);
            expect(n.y + n.h).toBeLessThanOrEqual(g.box.h + 0.01);
          }
        });
      }
    }
  }

  it("horizontal places children to the right of their parent", () => {
    const g = computeLayout(
      tree,
      sizes(() => ({ w: 190, h: 67 })),
      { orientation: "horizontal", narrow: false },
    );
    for (const c of g.connectors) expect(g.nodes.get(c.id)!.x).toBeGreaterThan(g.nodes.get(c.parentId)!.x + 190);
    expect(g.single).toBe(false);
  });

  it("horizontal centres nodes of different widths within their level (R07)", () => {
    const g = computeLayout(
      tree,
      sizes((id) => ({ w: id === "b" ? 120 : 300, h: 67 })),
      { orientation: "horizontal", narrow: false },
    );
    const a = g.nodes.get("a")!;
    const b = g.nodes.get("b")!;
    expect(a.x + a.w / 2).toBeCloseTo(b.x + b.w / 2);
    expect(b.x).toBeCloseTo(a.x + 90);
    // Sibling links bend on one shared line left of the level, whatever the node width.
    const bend = (id: string) => g.connectors.find((c) => c.id === id)!.d.match(/Q(-?[\d.]+) /)![1];
    expect(bend("b")).toBe(bend("a"));
  });

  it("vertical uses one column when narrow or the root has one branch", () => {
    expect(
      computeLayout(
        tree,
        sizes(() => ({ w: 190, h: 67 })),
        { orientation: "vertical", narrow: true },
      ).single,
    ).toBe(true);
    const g = computeLayout(
      tree,
      sizes(() => ({ w: 190, h: 67 })),
      { orientation: "vertical", narrow: false },
    );
    expect(g.single).toBe(false);
    expect(g.nodes.get("home")!.stack).toBe(false);
    expect(g.nodes.get("a1")!.stack).toBe(true);
  });

  it("folded branches pass no children", () => {
    const folded: LayoutTree = { id: "home", children: [{ id: "a", children: [] }] };
    const g = computeLayout(
      folded,
      sizes(() => ({ w: 190, h: 67 })),
      { orientation: "horizontal", narrow: false },
    );
    expect(g.order).toEqual(["home", "a"]);
  });

  it("activePath lists root to node", () => {
    const g = computeLayout(
      tree,
      sizes(() => ({ w: 190, h: 67 })),
      { orientation: "horizontal", narrow: false },
    );
    expect([...activePath(g, "c11")]).toEqual(["c11", "c1", "c", "home"]);
  });
});

describe("camera", () => {
  const view = viewportFor(1000, 800, false);

  it("fits the box inside the uncovered area and caps the scale", () => {
    const cam = fitCamera({ w: 2000, h: 600 }, view);
    expect(cam.scale).toBeCloseTo((1000 - 64) / 2000);
    expect(cam.x + (2000 * cam.scale) / 2).toBeCloseTo(view.cx);
    expect(fitCamera({ w: 100, h: 100 }, view).scale).toBe(1.12);
    expect(fitCamera({ w: 900, h: 100 }, view).scale).toBe(1);
  });

  it("zooms around a fixed point within limits", () => {
    const cam = { x: 10, y: 20, scale: 1 };
    const next = zoomCamera(cam, 2, 500, 400);
    expect((500 - next.x) / next.scale).toBeCloseTo((500 - cam.x) / cam.scale);
    expect(zoomCamera(cam, 99, 0, 0).scale).toBe(2.5);
    expect(zoomCamera(cam, 0.001, 0, 0).scale).toBe(0.1);
  });

  it("pinches around the finger midpoint and pans with it", () => {
    const cam = { x: 40, y: -20, scale: 0.8 };
    const world = (c: typeof cam, px: number, py: number) => ({ x: (px - c.x) / c.scale, y: (py - c.y) / c.scale });
    const zoomed = pinchCamera(cam, { x: 300, y: 200, distance: 100 }, { x: 300, y: 200, distance: 150 });
    expect(zoomed.scale).toBeCloseTo(1.2);
    expect(world(zoomed, 300, 200).x).toBeCloseTo(world(cam, 300, 200).x);
    expect(world(zoomed, 300, 200).y).toBeCloseTo(world(cam, 300, 200).y);
    const moved = pinchCamera(cam, { x: 300, y: 200, distance: 100 }, { x: 340, y: 170, distance: 50 });
    expect(moved.scale).toBeCloseTo(0.4);
    expect(world(moved, 340, 170).x).toBeCloseTo(world(cam, 300, 200).x);
    expect(world(moved, 340, 170).y).toBeCloseTo(world(cam, 300, 200).y);
    const panned = pinchCamera(cam, { x: 300, y: 200, distance: 100 }, { x: 310, y: 230, distance: 100 });
    expect(panned).toEqual({ x: 50, y: 10, scale: 0.8 });
  });

  it("keeps a pinch within the zoom limits", () => {
    expect(pinchCamera({ x: 0, y: 0, scale: 2 }, { x: 0, y: 0, distance: 10 }, { x: 0, y: 0, distance: 100 }).scale).toBe(2.5);
    expect(pinchCamera({ x: 0, y: 0, scale: 0.2 }, { x: 0, y: 0, distance: 100 }, { x: 0, y: 0, distance: 10 }).scale).toBe(0.1);
    // An auto-fitted camera below the minimum is not forced up by a pinch out that stays below it.
    expect(pinchCamera({ x: 0, y: 0, scale: 0.05 }, { x: 0, y: 0, distance: 100 }, { x: 0, y: 0, distance: 120 }).scale).toBeCloseTo(0.06);
    expect(pinchCamera({ x: 0, y: 0, scale: 0.05 }, { x: 0, y: 0, distance: 100 }, { x: 0, y: 0, distance: 50 }).scale).toBe(0.05);
  });

  it("ignores a degenerate pinch distance", () => {
    const cam = { x: 10, y: 20, scale: 1 };
    for (const [a, b] of [
      [0, 50],
      [50, 0],
      [Number.NaN, 50],
      [50, Number.POSITIVE_INFINITY],
    ]) {
      const next = pinchCamera(cam, { x: 100, y: 100, distance: a }, { x: 105, y: 100, distance: b });
      expect(next).toEqual({ x: 15, y: 20, scale: 1 });
    }
  });

  it("reveals only offscreen nodes", () => {
    const cam = { x: 0, y: 0, scale: 1 };
    expect(revealCamera(cam, { x: 100, y: 200, w: 190, h: 67 }, view)).toBeNull();
    const moved = revealCamera(cam, { x: 3000, y: 200, w: 190, h: 67 }, view)!;
    expect(moved.x + (3000 + 95) * moved.scale).toBeCloseTo(view.cx);
  });

  it("anchors a node to the same screen point", () => {
    const cam = anchorCamera({ x: 5, y: 5, scale: 0.5 }, { x: 100, y: 100 }, { x: 300, y: 40 });
    expect(300 * cam.scale + cam.x).toBeCloseTo(100 * 0.5 + 5);
    expect(40 * cam.scale + cam.y).toBeCloseTo(100 * 0.5 + 5);
  });

  it("computes the minimap viewport in world units", () => {
    const rect = minimapViewport({ x: -10, y: -10, scale: 1 }, { w: 2000, h: 2000 }, { w: 800, h: 600 });
    expect(rect).toEqual({ x: 10, y: 10, width: 800, height: 600 });
  });
});

describe("spread collections in the horizontal tree", () => {
  const spreadTree: LayoutTree = {
    id: "home",
    children: [
      { id: "about", children: [] },
      { id: "articles", children: [] },
      { id: "news", children: [{ id: "n1", children: [] }] },
    ],
  };
  const spreadSizes = new Map<string, Size>([
    ["home", { w: 190, h: 67 }],
    ["about", { w: 150, h: 67 }],
    ["articles", { w: 560, h: 320 }],
    ["news", { w: 190, h: 67 }],
    ["n1", { w: 190, h: 67 }],
  ]);

  it("keeps the other nodes of a widened level at its left edge", () => {
    const g = computeLayout(spreadTree, spreadSizes, { orientation: "horizontal", narrow: false, wide: new Set(["articles"]) });
    const [about, articles, news] = ["about", "articles", "news"].map((id) => g.nodes.get(id)!);
    expect(articles.x).toBe(news.x);
    // Ordinary nodes are centred among their own widths only, not in the spread node's width.
    expect(about.x).toBe(news.x + (190 - 150) / 2);
    // The next level still starts past the spread node.
    expect(g.nodes.get("n1")!.x).toBeGreaterThan(articles.x + articles.w);
    expect(overlaps(g)).toEqual([]);
  });

  it("centres a wide node in its level when it is not spread", () => {
    const g = computeLayout(spreadTree, spreadSizes, { orientation: "horizontal", narrow: false });
    expect(g.nodes.get("news")!.x).toBe(g.nodes.get("articles")!.x + (560 - 190) / 2);
  });
});
