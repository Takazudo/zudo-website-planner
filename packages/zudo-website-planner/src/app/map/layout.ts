/**
 * Sitemap geometry. Pure functions: callers measure node boxes in the DOM and
 * pass them in, so the same code runs in unit tests. Spacing values are the
 * R07 reference measurements.
 */

export interface LayoutTree {
  id: string;
  /** Children that are shown (an unfolded branch). Folded branches pass []. */
  children: LayoutTree[];
}

export interface Size {
  w: number;
  h: number;
}

export interface PlacedNode {
  id: string;
  parentId: string | null;
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Centre on the cross axis (y in horizontal, x in vertical). */
  mid: number;
  /** Laid out in an indented vertical column. */
  stack: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface Connector {
  /** Child node id; one connector per non-root node. */
  id: string;
  parentId: string;
  d: string;
  from: Point;
  to: Point;
}

export type Orientation = "horizontal" | "vertical";

export interface MapGeometry {
  orientation: Orientation;
  /** Vertical layout uses one indented column (narrow screens or a single branch). */
  single: boolean;
  nodes: Map<string, PlacedNode>;
  /** Pre-order node ids. */
  order: string[];
  connectors: Connector[];
  box: Size;
}

const H_GAP = 17;
const H_LEVEL_GAP = 68;
const V_GAP = 25;
const V_LEVEL_GAP = 65;
const STACK_INDENT = 27;
const STACK_GAP = 17;
const COLUMN_GAP = 32;
const ROOT_GAP = 62;
const CORNER = 11;

interface Work extends PlacedNode {
  kids: Work[];
  shift: number;
  /** Left edge of the node's level (horizontal layout); links bend before it. */
  level: number;
}

function build(tree: LayoutTree, sizes: ReadonlyMap<string, Size>, parentId: string | null, depth: number): Work {
  const size = sizes.get(tree.id) ?? { w: 0, h: 0 };
  const node: Work = { id: tree.id, parentId, depth, x: 0, y: 0, w: size.w, h: size.h, mid: 0, stack: false, kids: [], shift: 0, level: 0 };
  node.kids = tree.children.map((child) => build(child, sizes, tree.id, depth + 1));
  return node;
}

function walk(node: Work, fn: (node: Work) => void) {
  fn(node);
  node.kids.forEach((child) => walk(child, fn));
}

/** Tidy tree with contour packing: siblings sit as close as their subtrees allow. */
function layoutTree(root: Work, wide: ReadonlySet<string>): Size {
  const levels: number[] = [];
  // Width the ordinary nodes of a level are centred in; a wide node (a spread collection) does not push them off the level's left edge.
  const columns: number[] = [];
  walk(root, (n) => {
    levels[n.depth] = Math.max(levels[n.depth] ?? 0, n.w);
    if (!wide.has(n.id)) columns[n.depth] = Math.max(columns[n.depth] ?? 0, n.w);
  });
  const offset = [0];
  levels.forEach((size, i) => offset.push(offset[i] + size + H_LEVEL_GAP));
  const pack = (n: Work): { low: number[]; high: number[] } => {
    const low: number[] = [];
    const high: number[] = [];
    for (const child of n.kids) {
      const sub = pack(child);
      let shift = 0;
      sub.low.forEach((v, d) => {
        if (high[d] != null) shift = Math.max(shift, high[d] + H_GAP - v);
      });
      child.shift = shift;
      sub.low.forEach((v, d) => {
        low[d] = Math.min(low[d] ?? Infinity, v + shift);
        high[d] = sub.high[d] + shift;
      });
    }
    const anchor = n.kids.length ? (n.kids[0].shift + n.kids[n.kids.length - 1].shift) / 2 : 0;
    n.kids.forEach((child) => (child.shift -= anchor));
    return { low: [-n.h / 2, ...low.map((v) => v - anchor)], high: [n.h / 2, ...high.map((v) => v - anchor)] };
  };
  const range = pack(root);
  const begin = Math.min(...range.low);
  const extent = Math.max(...range.high) - begin;
  const position = (n: Work, middle: number) => {
    n.mid = middle;
    // Centred in its level like R07; links still share the elbow line left of the level.
    n.level = offset[n.depth];
    n.x = n.level + (wide.has(n.id) ? 0 : ((columns[n.depth] ?? n.w) - n.w) / 2);
    n.y = middle - n.h / 2;
    n.kids.forEach((child) => position(child, middle + child.shift));
  };
  position(root, -begin);
  return { w: offset[offset.length - 1] - H_LEVEL_GAP, h: extent };
}

/** Root on top, one indented column per first-level branch (or a single column). */
function layoutStack(root: Work, single: boolean): Size {
  let bottom = 0;
  const group = (top: Work) => {
    let width = top.w;
    let y = 0;
    const items: Work[] = [];
    const place = (n: Work, x: number) => {
      n.x = x;
      n.y = y;
      n.stack = true;
      items.push(n);
      width = Math.max(width, x + n.w);
      y += n.h + STACK_GAP;
      n.kids.forEach((child) => place(child, x + STACK_INDENT));
    };
    place(top, 0);
    return { items, width };
  };
  const columns = single ? [group(root)] : root.kids.map(group);
  const total = columns.reduce((sum, c) => sum + c.width + COLUMN_GAP, -COLUMN_GAP);
  let x = Math.max(0, (root.w - total) / 2);
  for (const column of columns) {
    for (const n of column.items) {
      n.x += x;
      n.y += single ? 0 : root.h + ROOT_GAP;
      bottom = Math.max(bottom, n.y + n.h);
    }
    x += column.width + COLUMN_GAP;
  }
  if (!single) {
    root.stack = false;
    root.x = Math.max(0, total - root.w) / 2;
    root.y = 0;
  }
  walk(root, (n) => (n.mid = n.x + n.w / 2));
  return { w: Math.max(total, root.w), h: bottom };
}

/** Rounded elbow from a parent edge to a child edge. */
function elbow(from: Point, to: Point, center: number, vertical: boolean): string {
  // In vertical layouts the main axis is y; work in (main, cross) and swap on output.
  const a = vertical ? from.y : from.x;
  const b = vertical ? from.x : from.y;
  const c = vertical ? to.y : to.x;
  const d = vertical ? to.x : to.y;
  const sign = Math.sign(d - b);
  const r = Math.min(CORNER, Math.abs(d - b) / 2);
  const pt = (main: number, cross: number) => (vertical ? `${round(cross)} ${round(main)}` : `${round(main)} ${round(cross)}`);
  return (
    `M${pt(a, b)} L${pt(center - r, b)} Q${pt(center, b)} ${pt(center, b + sign * r)} ` +
    `L${pt(center, d - sign * r)} Q${pt(center, d)} ${pt(center + r, d)} L${pt(c, d)}`
  );
}

const round = (value: number) => Math.round(value * 100) / 100;

function connectorFor(n: Work, p: Work, geometry: { vertical: boolean; single: boolean }): Connector {
  if (geometry.vertical && (geometry.single || p.parentId !== null)) {
    const from = { x: p.x + 12, y: p.y + p.h };
    const to = { x: n.x, y: n.y + n.h / 2 };
    const r = Math.min(9, Math.max(0, to.y - from.y), Math.max(0, to.x - from.x));
    const d = `M${round(from.x)} ${round(from.y)} V${round(to.y - r)} q0 ${round(r)} ${round(r)} ${round(r)} H${round(to.x)}`;
    return { id: n.id, parentId: p.id, d, from, to };
  }
  if (geometry.vertical) {
    const from = { x: p.mid, y: p.y + p.h };
    const to = { x: n.mid, y: n.y };
    return { id: n.id, parentId: p.id, d: elbow(from, to, p.y + p.h + ROOT_GAP / 2, true), from, to };
  }
  const from = { x: p.x + p.w, y: p.mid };
  const to = { x: n.x, y: n.mid };
  return { id: n.id, parentId: p.id, d: elbow(from, to, n.level - H_LEVEL_GAP / 2, false), from, to };
}

export function computeLayout(
  tree: LayoutTree,
  sizes: ReadonlyMap<string, Size>,
  options: { orientation: Orientation; narrow: boolean; wide?: ReadonlySet<string> },
): MapGeometry {
  const root = build(tree, sizes, null, 0);
  const vertical = options.orientation === "vertical";
  const single = vertical && (options.narrow || root.kids.length < 2);
  const box = vertical ? layoutStack(root, single) : layoutTree(root, options.wide ?? new Set());
  const nodes = new Map<string, PlacedNode>();
  const order: string[] = [];
  const connectors: Connector[] = [];
  const byId = new Map<string, Work>();
  walk(root, (n) => byId.set(n.id, n));
  walk(root, (n) => {
    const { kids: _kids, shift: _shift, level: _level, ...placed } = n;
    nodes.set(n.id, placed);
    order.push(n.id);
    if (n.parentId !== null) connectors.push(connectorFor(n, byId.get(n.parentId)!, { vertical, single }));
  });
  return { orientation: options.orientation, single, nodes, order, connectors, box };
}

/** Ids from the root to the given node, inclusive, following the visible layout. */
export function activePath(geometry: MapGeometry, id: string): Set<string> {
  const path = new Set<string>();
  for (let n = geometry.nodes.get(id); n; n = n.parentId === null ? undefined : geometry.nodes.get(n.parentId)) path.add(n.id);
  return path;
}

/* Camera ---------------------------------------------------------------- */

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

/** The part of the stage that is not covered by the floating map controls. */
export interface Viewport {
  w: number;
  h: number;
  top: number;
  bottom: number;
  cx: number;
  cy: number;
  /** Narrow (drawer) screens use tighter fit margins. */
  compact: boolean;
  /** Height reserved below the toolbar for a row of controls, included in top. */
  row: number;
}

export const MIN_SCALE = 0.1;
export const MAX_SCALE = 2.5;

/** Below this fitted scale a narrowed horizontal map opens at READABLE_SCALE instead. */
const UNREADABLE_SCALE = 0.4;
const READABLE_SCALE = 0.6;

export function viewportFor(w: number, h: number, compact: boolean, row = 0): Viewport {
  const top = (h <= 650 ? 66 : 82) + row;
  const bottom = h <= 650 ? 70 : compact ? 86 : 104;
  return { w, h, top, bottom, cx: w / 2, cy: (h + top - bottom) / 2, compact, row };
}

export function fitCamera(box: Size, view: Viewport): Camera {
  let scale = Math.max(
    0.001,
    Math.min((view.w - (view.compact ? 36 : 64)) / Math.max(box.w, 1), (view.h - view.top - view.bottom) / Math.max(box.h, 1), 1.12),
  );
  if (scale >= 1 && scale < 1.08) scale = 1;
  return { x: view.cx - (box.w * scale) / 2, y: view.cy - (box.h * scale) / 2, scale };
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * The automatic view after a layout change: fit, except that a wide vertical
 * map stays readable around the selection and a narrow single column fills
 * the width (R07 behaviour). With readable, a horizontal map too tall to read
 * when fitted starts at its root instead.
 */
export function autoCamera(
  geometry: MapGeometry,
  view: Viewport,
  selectedId: string,
  options: { narrowScreen: boolean; readable?: boolean },
): Camera {
  const { narrowScreen, readable = false } = options;
  const fitted = fitCamera(geometry.box, view);
  if (geometry.orientation !== "vertical") {
    const root = geometry.nodes.get(geometry.order[0]);
    if (!readable || !root || fitted.scale >= UNREADABLE_SCALE) return fitted;
    return { scale: READABLE_SCALE, x: (view.compact ? 18 : 32) - root.x * READABLE_SCALE, y: view.cy - root.mid * READABLE_SCALE };
  }
  const box = geometry.box;
  if (!geometry.single && fitted.scale < 0.56 && view.w >= 580) {
    const scale = 0.75;
    const mid = geometry.nodes.get(selectedId)?.mid ?? box.w / 2;
    return {
      scale,
      x: clamp(view.cx - mid * scale, view.w - box.w * scale - 24, 24),
      y: Math.max(84, view.cy - (box.h * scale) / 2),
    };
  }
  if (geometry.single && narrowScreen && fitted.scale < 0.78) {
    const scale = Math.min(1, (view.w - 40) / Math.max(box.w, 1));
    return { scale, x: (view.w - box.w * scale) / 2, y: 78 + view.row };
  }
  return fitted;
}

/** Zooms around a stage point, keeping that point fixed on screen. */
export function zoomCamera(camera: Camera, scale: number, px: number, py: number): Camera {
  const next = clamp(scale, Math.min(MIN_SCALE, camera.scale), MAX_SCALE);
  return { x: px - ((px - camera.x) * next) / camera.scale, y: py - ((py - camera.y) * next) / camera.scale, scale: next };
}

/** Two-finger state: the midpoint of the fingers in stage coordinates and the distance between them. */
export interface PinchPoint {
  x: number;
  y: number;
  distance: number;
}

/**
 * One pinch step: scales by the change in finger distance around the previous midpoint, then follows the
 * midpoint, so the world point under the fingers stays under them and a two-finger drag also pans.
 */
export function pinchCamera(camera: Camera, previous: PinchPoint, next: PinchPoint): Camera {
  const ratio = next.distance / previous.distance;
  const scale = Number.isFinite(ratio) && ratio > 0 ? camera.scale * ratio : camera.scale;
  const zoomed = zoomCamera(camera, scale, previous.x, previous.y);
  return { scale: zoomed.scale, x: zoomed.x + next.x - previous.x, y: zoomed.y + next.y - previous.y };
}

/** Moves the camera to show a node only when it is outside the uncovered viewport. */
export function revealCamera(camera: Camera, node: Pick<PlacedNode, "x" | "y" | "w" | "h">, view: Viewport): Camera | null {
  const x = node.x * camera.scale + camera.x;
  const y = node.y * camera.scale + camera.y;
  const inside =
    x >= 8 && y >= view.top - 4 && x + node.w * camera.scale <= view.w - 8 && y + node.h * camera.scale <= view.h - view.bottom + 4;
  if (inside) return null;
  const scale = Math.max(camera.scale, Math.min(1, (view.w - 30) / Math.max(node.w, 1)));
  return { scale, x: view.cx - (node.x + node.w / 2) * scale, y: view.cy - (node.y + node.h / 2) * scale };
}

/** Keeps a node at the same screen position after the layout moved it. */
export function anchorCamera(camera: Camera, before: Point, after: Point): Camera {
  return { scale: camera.scale, x: camera.x + (before.x - after.x) * camera.scale, y: camera.y + (before.y - after.y) * camera.scale };
}

/** The visible world rectangle for the minimap, clamped near the layout box. */
export function minimapViewport(camera: Camera, box: Size, stage: Size): { x: number; y: number; width: number; height: number } {
  const x = clamp(-camera.x / camera.scale, -20, box.w + 20);
  const y = clamp(-camera.y / camera.scale, -20, box.h + 20);
  return {
    x,
    y,
    width: Math.max(0, Math.min((stage.w - camera.x) / camera.scale, box.w + 20) - x),
    height: Math.max(0, Math.min((stage.h - camera.y) / camera.scale, box.h + 20) - y),
  };
}

/** Centres the camera on a world point (minimap navigation). */
export function centerOn(camera: Camera, point: Point, view: Viewport): Camera {
  return { scale: camera.scale, x: view.cx - point.x * camera.scale, y: view.cy - point.y * camera.scale };
}

/** What a stage resize does to the camera (R07 workspace ResizeObserver). */
export interface StageResize {
  /** The camera is still the automatic fit: no pan, zoom, reveal or minimap jump since. */
  autoFit: boolean;
  /** The drawer breakpoint was crossed: the view returns to auto-fit. */
  compactChanged: boolean;
  /** This resize comes from undocking the details panel to float or minimized. */
  undocking: boolean;
  compact: boolean;
}

export function stageResizeAction(resize: StageResize): { autoFit: boolean; refit: boolean } {
  const autoFit = resize.autoFit || resize.compactChanged;
  if (resize.undocking && !resize.compact) return { autoFit, refit: false };
  return { autoFit, refit: autoFit };
}
