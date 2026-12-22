import { computed, signal, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import { displayLabel, type PlannerCollection, type PlannerNode } from "../../model/index.js";
import { readStored, writeStored } from "../state/storage.js";
import type { PlannerStore } from "../state/store.js";
import { treeState } from "../tree/tree-state.js";
import type { Camera, LayoutTree, Orientation } from "./layout.js";

export type NodeWidthMode = "fixed" | "max" | "auto";

/** Per-browser display preferences for the sitemap. */
export interface MapView {
  mode: NodeWidthMode;
  /** Node width (fixed) or maximum width (max), in px. */
  width: number;
  /** Show the formal title instead of the compact label. */
  full: boolean;
  paths: boolean;
  /** Print mark names on marked nodes. */
  markNames: boolean;
}

export const MAP_VIEW_KEY = "map:v1";
export const NODE_WIDTH_MIN = 140;
export const NODE_WIDTH_MAX = 360;
export const NODE_WIDTH_STEP = 10;
export const MAP_VIEW_DEFAULTS: Readonly<MapView> = Object.freeze({
  mode: "fixed",
  width: 190,
  full: false,
  paths: true,
  markNames: false,
});
const MODES: readonly NodeWidthMode[] = ["fixed", "max", "auto"];

export function clampNodeWidth(value: number): number {
  if (!Number.isFinite(value)) return MAP_VIEW_DEFAULTS.width;
  const stepped = Math.round(value / NODE_WIDTH_STEP) * NODE_WIDTH_STEP;
  return Math.min(NODE_WIDTH_MAX, Math.max(NODE_WIDTH_MIN, stepped));
}

/** Accepts stored data of any shape and keeps only valid fields. */
export function normalizeMapView(raw: unknown): MapView {
  const view: MapView = { ...MAP_VIEW_DEFAULTS };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return view;
  const record = raw as Record<string, unknown>;
  if (MODES.includes(record.mode as NodeWidthMode)) view.mode = record.mode as NodeWidthMode;
  if (typeof record.width === "number" && Number.isFinite(record.width)) view.width = clampNodeWidth(record.width);
  if (typeof record.full === "boolean") view.full = record.full;
  if (typeof record.paths === "boolean") view.paths = record.paths;
  if (typeof record.markNames === "boolean") view.markNames = record.markNames;
  return view;
}

/** Text shown on a node and in the tree for the current name setting. */
export function nodeName(node: Pick<PlannerNode, "title" | "label">, full: boolean): string {
  return full ? node.title : displayLabel(node);
}

/** Last path segment for child nodes; the root shows its full path. */
export function relativePath(path: string, isRoot: boolean): string {
  if (isRoot) return path;
  const last = path.split("/").filter(Boolean).pop();
  return last ? "/" + last + (path.endsWith("/") ? "/" : "") : path;
}

/** Projects small enough to show completely on first view. */
const OPEN_ALL_LIMIT = 12;

/**
 * First map view of a project: small projects open completely; larger ones
 * show the first level plus the branches that lead to the selection.
 */
export function initialClosed(root: PlannerNode, selectedId: string): Set<string> {
  const closed = new Set<string>();
  let count = 0;
  let keep: string[] = [];
  const visit = (node: PlannerNode, depth: number, ancestry: string[]) => {
    count++;
    const path = [...ancestry, node.id];
    if (node.id === selectedId || node.collections?.some((c) => c.id === selectedId || c.pages.some((p) => p.id === selectedId)))
      keep = path;
    count += node.collections?.length ?? 0;
    if (depth > 0 && hasKids(node)) closed.add(node.id);
    node.children?.forEach((child) => visit(child, depth + 1, path));
  };
  visit(root, 0, []);
  if (count <= OPEN_ALL_LIMIT) return new Set();
  keep.forEach((id) => closed.delete(id));
  return closed;
}

/** True when a page has rows below it on the map or in the tree: child pages or collections. */
export function hasKids(node: PlannerNode): boolean {
  return Boolean(node.children?.length || node.collections?.length);
}

/** Branch ids below the root; folding them all leaves the first level. */
export function branchIds(root: PlannerNode): string[] {
  const out: string[] = [];
  const visit = (node: PlannerNode, depth: number) => {
    if (depth > 0 && hasKids(node)) out.push(node.id);
    node.children?.forEach((child) => visit(child, depth + 1));
  };
  visit(root, 0);
  return out;
}

export interface VisiblePage {
  kind: "page";
  id: string;
  node: PlannerNode;
  parentId: string | null;
  depth: number;
  branch: boolean;
  open: boolean;
}

/**
 * A collection drawn as one map node: a stacked card, or, when spread, one frame that holds a
 * tile per member page. Either way the layout sees a single node.
 */
export interface VisibleCollection {
  kind: "collection";
  id: string;
  collection: PlannerCollection;
  parentId: string;
  depth: number;
  branch: false;
  /** Spread: the member pages are shown as tiles inside the node. */
  open: boolean;
}

/** Member tiles one spread collection mounts; the rest are reached through the collection's list. */
export const SPREAD_MEMBER_LIMIT = 200;

/** Tile columns of a spread collection: wide in the horizontal tree, narrow in the indented columns. */
export function spreadColumns(count: number, orientation: Orientation, narrow: boolean): number {
  const shown = Math.min(count, SPREAD_MEMBER_LIMIT + 1);
  if (orientation === "vertical") return Math.max(1, Math.min(narrow ? 2 : 3, shown));
  return Math.max(1, Math.min(8, Math.ceil(Math.sqrt(shown / 2))));
}

/** Ids of every collection in the project, folded branches included. */
export function collectionIds(root: PlannerNode): string[] {
  const out: string[] = [];
  const visit = (node: PlannerNode) => {
    node.children?.forEach(visit);
    node.collections?.forEach((collection) => out.push(collection.id));
  };
  visit(root);
  return out;
}

export type VisibleEntry = VisiblePage | VisibleCollection;

const NONE: ReadonlySet<string> = new Set();

/** Nodes shown on the map for a fold state, in pre-order, and the matching layout tree. Collections follow a page's child pages. */
export function visibleMap(
  root: PlannerNode,
  closed: ReadonlySet<string>,
  spread: ReadonlySet<string> = NONE,
): { entries: VisibleEntry[]; tree: LayoutTree } {
  const entries: VisibleEntry[] = [];
  const visit = (node: PlannerNode, parentId: string | null, depth: number): LayoutTree => {
    const branch = hasKids(node);
    const open = branch && !closed.has(node.id);
    entries.push({ kind: "page", id: node.id, node, parentId, depth, branch, open });
    if (!open) return { id: node.id, children: [] };
    const children = (node.children ?? []).map((child) => visit(child, node.id, depth + 1));
    for (const collection of node.collections ?? []) {
      entries.push({
        kind: "collection",
        id: collection.id,
        collection,
        parentId: node.id,
        depth: depth + 1,
        branch: false,
        open: spread.has(collection.id),
      });
      children.push({ id: collection.id, children: [] });
    }
    return { id: node.id, children };
  };
  const tree = visit(root, null, 0);
  return { entries, tree };
}

export interface MapState {
  view: ReadonlySignal<MapView>;
  orientation: Signal<Orientation>;
  /** Identifies what the map shows: the project and, while narrowed, the branch. */
  viewKey: ReadonlySignal<string>;
  /** Map folds of the current view; independent of the tree. The whole map and each narrowed branch keep their own. */
  closed: ReadonlySignal<ReadonlySet<string>>;
  /** Collections whose member pages are spread on the map; separate from the folds, so fold-all never touches it. */
  spread: ReadonlySignal<ReadonlySet<string>>;
  setSpread(spread: ReadonlySet<string>): void;
  /** What the map draws for the current folds. */
  visible: ReadonlySignal<{ entries: VisibleEntry[]; tree: LayoutTree }>;
  /** Ids of the drawn nodes, including the member tiles of spread collections. */
  drawn: ReadonlySignal<ReadonlySet<string>>;
  /** Pan and zoom. Changes only through map interaction, explicit fit and stage resizes while auto-fitting. */
  camera: Signal<Camera>;
  /** True until the user pans or zooms; the view then refits after layout and window size changes. */
  autoFit: boolean;
  /** Set when everything was asked for: automatic refits then show the whole branch, even if it is too tall to read. */
  showAll: boolean;
  setView(patch: Partial<MapView>): void;
  resetView(): void;
  setClosed(closed: ReadonlySet<string>): void;
  /** Stores the first-view folds of the current view so later reads do not depend on the selection. */
  ensure(): void;
}

const states = new WeakMap<PlannerStore, MapState>();

export function mapState(store: PlannerStore): MapState {
  const existing = states.get(store);
  if (existing) return existing;
  const view = signal<MapView>(normalizeMapView(readStored(MAP_VIEW_KEY)));
  const narrow = typeof window !== "undefined" && window.innerWidth <= 650;
  const orientation = signal<Orientation>(narrow ? "vertical" : "horizontal");
  const { root, narrowed } = treeState(store);
  // From the resolved root: a scope whose page is gone shows, and folds, the whole map.
  const viewKey = computed(() => store.activeFile.value + "\u0000" + (narrowed.value ? root.value.id : ""));
  const closedByView = signal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const closed = computed(() => closedByView.value.get(viewKey.value) ?? initialFor(viewKey.value));
  const spreadByFile = signal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const spread = computed(() => spreadByFile.value.get(store.activeFile.value) ?? NONE);
  // Fold state is remembered per view while the tab is open.
  const initial = new Map<string, ReadonlySet<string>>();
  function initialFor(key: string): ReadonlySet<string> {
    let set = initial.get(key);
    if (!set) {
      set = initialClosed(root.value, store.selectedId.value);
      initial.set(key, set);
    }
    return set;
  }
  const visible = computed(() => visibleMap(root.value, closed.value, spread.value));
  const drawn = computed<ReadonlySet<string>>(() => {
    const ids = new Set<string>();
    for (const entry of visible.value.entries) {
      ids.add(entry.id);
      if (entry.kind === "collection" && entry.open)
        for (const page of entry.collection.pages.slice(0, SPREAD_MEMBER_LIMIT)) ids.add(page.id);
    }
    return ids;
  });
  const state: MapState = {
    view,
    orientation,
    viewKey,
    closed,
    spread,
    visible,
    drawn,
    setSpread(next) {
      const map = new Map(spreadByFile.value);
      map.set(store.activeFile.value, next);
      spreadByFile.value = map;
    },
    camera: signal<Camera>({ x: 0, y: 0, scale: 1 }),
    autoFit: true,
    showAll: false,
    setView(patch) {
      const next = normalizeMapView({ ...view.value, ...patch });
      view.value = next;
      writeStored(MAP_VIEW_KEY, next);
    },
    resetView() {
      view.value = { ...MAP_VIEW_DEFAULTS };
      writeStored(MAP_VIEW_KEY, undefined);
    },
    ensure() {
      const key = viewKey.value;
      if (!closedByView.value.has(key)) closedByView.value = new Map(closedByView.value).set(key, initialFor(key));
    },
    setClosed(next) {
      closedByView.value = new Map(closedByView.value).set(viewKey.value, next);
    },
  };
  state.ensure();
  states.set(store, state);
  return state;
}
