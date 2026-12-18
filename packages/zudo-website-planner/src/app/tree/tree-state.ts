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

export interface TreeState {
  /** Collapsed rows of the active project's tree; independent of the map. */
  closed: ReadonlySignal<ReadonlySet<string>>;
  setClosed(closed: ReadonlySet<string>): void;
  toggle(id: string): void;
}

const states = new WeakMap<PlannerStore, TreeState>();
const EMPTY: ReadonlySet<string> = new Set();

export function treeState(store: PlannerStore): TreeState {
  const existing = states.get(store);
  if (existing) return existing;
  const byFile = signal<ReadonlyMap<string, ReadonlySet<string>>>(new Map());
  const closed = computed(() => byFile.value.get(store.activeFile.value) ?? EMPTY);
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
  };
  states.set(store, state);
  return state;
}
