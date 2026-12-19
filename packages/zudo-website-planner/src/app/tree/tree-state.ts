import { computed, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import type { PlannerNode } from "../../model/index.js";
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

export interface SearchMatch {
  node: PlannerNode;
  depth: number;
  titleMatch: boolean;
  labelMatch: boolean;
  pathMatch: boolean;
}

/** Pages whose title, label or path contains the query, in tree order. */
export function searchTree(root: PlannerNode, query: string): SearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: SearchMatch[] = [];
  const visit = (node: PlannerNode, depth: number) => {
    const titleMatch = node.title.toLowerCase().includes(q);
    const labelMatch = Boolean(node.label?.toLowerCase().includes(q));
    const pathMatch = node.path.toLowerCase().includes(q);
    if (titleMatch || labelMatch || pathMatch) out.push({ node, depth, titleMatch, labelMatch, pathMatch });
    node.children?.forEach((child) => visit(child, depth + 1));
  };
  visit(root, 0);
  return out;
}

/** Ids of every branch below the root (the rows that fold-all collapses). */
export function treeBranchIds(root: PlannerNode): string[] {
  const out: string[] = [];
  const visit = (node: PlannerNode, depth: number) => {
    if (depth > 0 && node.children?.length) out.push(node.id);
    node.children?.forEach((child) => visit(child, depth + 1));
  };
  visit(root, 0);
  return out;
}

/** Root-to-node chain of the page with this id, or null when the tree has no such page. */
export function nodeTrail(root: PlannerNode, id: string): PlannerNode[] | null {
  if (root.id === id) return [root];
  for (const child of root.children ?? []) {
    const trail = nodeTrail(child, id);
    if (trail) return [root, ...trail];
  }
  return null;
}

/** The node the narrowed sidebar shows as its only root; the whole tree when the scope is unset or gone. */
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

/** The narrowest scope at or above the current one whose subtree contains the selected page. */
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
  const visit = (node: PlannerNode) => {
    count++;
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
  /** Id of the branch the sidebar is narrowed to, or null for the whole tree. */
  scope: ReadonlySignal<string | null>;
  setScope(scope: string | null): void;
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
  };
  states.set(store, state);
  return state;
}
