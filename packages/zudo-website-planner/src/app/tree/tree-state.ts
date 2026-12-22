import { computed, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import type { PlannerCollection, PlannerNode } from "../../model/index.js";
import type { PlannerStore } from "../state/store.js";

export interface TextSegment {
  text: string;
  match: boolean;
}

/** Splits text into matching and non-matching runs for a case-insensitive query. */
export function highlight(text: string, query: string): TextSegment[] {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, match: false }];
  const lower = text.toLowerCase();
  // Case folding can change string length (rare outside ASCII); fall back to no highlight then.
  if (lower.length !== text.length) return [{ text, match: lower.includes(q) }];
  const out: TextSegment[] = [];
  let from = 0;
  for (let at = lower.indexOf(q); at !== -1; at = lower.indexOf(q, at + q.length)) {
    if (at > from) out.push({ text: text.slice(from, at), match: false });
    out.push({ text: text.slice(at, at + q.length), match: true });
    from = at + q.length;
  }
  if (from < text.length) out.push({ text: text.slice(from), match: false });
  return out.length ? out : [{ text, match: false }];
}

export interface PageMatch {
  kind: "page";
  node: PlannerNode;
  depth: number;
  titleMatch: boolean;
  labelMatch: boolean;
  pathMatch: boolean;
  /** The collection that holds the page, and the page the collection sits under. */
  collection?: PlannerCollection;
  holder?: PlannerNode;
}

export interface CollectionMatch {
  kind: "collection";
  collection: PlannerCollection;
  holder: PlannerNode;
  depth: number;
  titleMatch: boolean;
  labelMatch: boolean;
}

export type SearchMatch = PageMatch | CollectionMatch;

/** Rows the search list mounts at once; the rest are counted and reached by a narrower query. */
export const SEARCH_RENDER_LIMIT = 200;

const contains = (text: string | undefined, q: string) => Boolean(text?.toLowerCase().includes(q));

/**
 * Pages and collections whose title, label or path contains the query, in tree order. A page's
 * collections follow its child pages; a collection's matching members follow the collection.
 */
export function searchTree(root: PlannerNode, query: string): SearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: SearchMatch[] = [];
  const page = (node: PlannerNode, depth: number, collection?: PlannerCollection, holder?: PlannerNode) => {
    const titleMatch = contains(node.title, q);
    const labelMatch = contains(node.label, q);
    const pathMatch = contains(node.path, q);
    if (titleMatch || labelMatch || pathMatch)
      out.push({ kind: "page", node, depth, titleMatch, labelMatch, pathMatch, collection, holder });
  };
  const visit = (node: PlannerNode, depth: number) => {
    page(node, depth);
    node.children?.forEach((child) => visit(child, depth + 1));
    for (const collection of node.collections ?? []) {
      const titleMatch = contains(collection.title, q);
      const labelMatch = contains(collection.label, q);
      if (titleMatch || labelMatch) out.push({ kind: "collection", collection, holder: node, depth: depth + 1, titleMatch, labelMatch });
      for (const member of collection.pages) page(member, depth + 2, collection, node);
    }
  };
  visit(root, 0);
  return out;
}

/** Ids of every branch below the root (the rows that fold-all collapses). */
export function treeBranchIds(root: PlannerNode): string[] {
  const out: string[] = [];
  const visit = (node: PlannerNode, depth: number) => {
    if (depth > 0 && (node.children?.length || node.collections?.length)) out.push(node.id);
    node.children?.forEach((child) => visit(child, depth + 1));
  };
  visit(root, 0);
  return out;
}

/**
 * Root-to-node chain of the page with this id, or null when the tree has no such page. A page
 * inside a collection ends the chain after the page that holds the collection; a collection id
 * resolves to the chain of that page.
 */
export function nodeTrail(root: PlannerNode, id: string): PlannerNode[] | null {
  if (root.id === id) return [root];
  for (const collection of root.collections ?? []) {
    if (collection.id === id) return [root];
    const member = collection.pages.find((page) => page.id === id);
    if (member) return [root, member];
  }
  for (const child of root.children ?? []) {
    const trail = nodeTrail(child, id);
    if (trail) return [root, ...trail];
  }
  return null;
}

/** The node the narrowed sidebar and map show as their only root; the whole tree when the scope is unset or gone. */
export function scopeRoot(root: PlannerNode, scope: string | null): PlannerNode {
  if (scope === null) return root;
  return nodeTrail(root, scope)?.at(-1) ?? root;
}

/** The scope one level above the current one; null once that reaches the project root. */
export function broaderScope(root: PlannerNode, scope: string | null): string | null {
  if (scope === null) return null;
  const trail = nodeTrail(root, scope);
  if (!trail || trail.length <= 2) return null;
  return trail[trail.length - 2]!.id;
}

/** The narrowest scope at or above the current one whose subtree contains the selected page or collection. */
export function scopeForSelection(root: PlannerNode, scope: string | null, selected: string): string | null {
  const scopeTrail = scope === null ? null : nodeTrail(root, scope);
  if (!scopeTrail) return null;
  const selectedTrail = nodeTrail(root, selected);
  if (!selectedTrail) return scope;
  let shared = 0;
  while (shared < scopeTrail.length && scopeTrail[shared]!.id === selectedTrail[shared]?.id) shared++;
  return shared <= 1 ? null : scopeTrail[shared - 1]!.id;
}

/** Projects up to this size open every sidebar branch on first view. */
export const TREE_OPEN_ALL_LIMIT = 100;

/**
 * First sidebar view of a project: small projects open completely; larger ones show the first
 * level, so a production-scale site opens as a readable outline instead of hundreds of rows.
 * The selection's ancestors are opened separately when the panel reveals the selected row.
 */
export function initialTreeClosed(root: PlannerNode): Set<string> {
  let count = 0;
  // Collection rows count; their member pages are not rows in the tree.
  const visit = (node: PlannerNode) => {
    count += 1 + (node.collections?.length ?? 0);
    node.children?.forEach(visit);
  };
  visit(root);
  return count <= TREE_OPEN_ALL_LIMIT ? new Set() : new Set(treeBranchIds(root));
}

export interface TreeState {
  /** Collapsed rows of the active project's tree; independent of the map. */
  closed: ReadonlySignal<ReadonlySet<string>>;
  setClosed(closed: ReadonlySet<string>): void;
  toggle(id: string): void;
  /** Id of the branch the sidebar and the map are narrowed to, or null for the whole tree. */
  scope: ReadonlySignal<string | null>;
  setScope(scope: string | null): void;
  /** Widens the scope until it holds a newly selected page or collection. */
  follow(id: string): void;
  /** The page the sidebar and the map show as their root. */
  root: ReadonlySignal<PlannerNode>;
  /** True when the page or collection is in the shown branch, folded away or not. */
  contains(id: string): boolean;
  /** True while only one branch is shown. */
  narrowed: ReadonlySignal<boolean>;
}

const states = new WeakMap<PlannerStore, TreeState>();
const EMPTY: ReadonlySet<string> = new Set();

export function treeState(store: PlannerStore): TreeState {
  const existing = states.get(store);
  if (existing) return existing;
  const byFile = signal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  // Fold state is remembered per project while the tab is open; the first view depends on size.
  const initial = new Map<string, ReadonlySet<string>>();
  const initialFor = (file: string): ReadonlySet<string> => {
    let set = initial.get(file);
    if (!set) {
      const record = store.projects.value.find((r) => r.file === file);
      if (!record) return EMPTY;
      set = initialTreeClosed(record.current.root);
      initial.set(file, set);
    }
    return set;
  };
  const closed = computed(() => byFile.value.get(store.activeFile.value) ?? initialFor(store.activeFile.value));
  const scopeByFile = signal<ReadonlyMap<string, string | null>>(new Map());
  const scope = computed(() => scopeByFile.value.get(store.activeFile.value) ?? null);
  const root = computed(() => scopeRoot(store.project.value.root, scope.value));
  const state: TreeState = {
    closed,
    setClosed(next) {
      const map = new Map(byFile.value);
      map.set(store.activeFile.value, next);
      byFile.value = map;
    },
    toggle(id) {
      const next = new Set(closed.value);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      state.setClosed(next);
    },
    scope,
    setScope(next) {
      const map = new Map(scopeByFile.value);
      map.set(store.activeFile.value, next);
      scopeByFile.value = map;
    },
    follow(id) {
      const wider = scopeForSelection(store.project.value.root, scope.value, id);
      if (wider !== scope.value) state.setScope(wider);
    },
    root,
    contains: (id) => nodeTrail(root.value, id) !== null,
    narrowed: computed(() => root.value !== store.project.value.root),
  };
  states.set(store, state);
  return state;
}
