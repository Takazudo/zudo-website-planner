import type { PlannerNode, PlannerProject } from "./types.js";

export interface FlatNode {
  node: PlannerNode;
  parentId: string | null;
  depth: number;
  /** Position among siblings. */
  index: number;
  /** Ids from the root to this node, inclusive. */
  ancestry: string[];
}

/** Depth-first, pre-order list of every node with its tree context. */
export function flattenTree(root: PlannerNode): FlatNode[] {
  const out: FlatNode[] = [];
  const walk = (node: PlannerNode, parentId: string | null, depth: number, index: number, ancestry: string[]) => {
    const path = [...ancestry, node.id];
    out.push({ node, parentId, depth, index, ancestry: path });
    node.children?.forEach((child, i) => walk(child, node.id, depth + 1, i, path));
  };
  walk(root, null, 0, 0, []);
  return out;
}

export function indexTree(root: PlannerNode): Map<string, FlatNode> {
  return new Map(flattenTree(root).map((entry) => [entry.node.id, entry]));
}

export function findNode(root: PlannerNode, id: string): PlannerNode | undefined {
  if (root.id === id) return root;
  for (const child of root.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

export function projectStats(project: PlannerProject): { pages: number; depth: number } {
  const flat = flattenTree(project.root);
  return { pages: flat.length, depth: flat.reduce((max, entry) => Math.max(max, entry.depth + 1), 0) };
}

/** Display text for compact diagrams: label when present, otherwise title. */
export function displayLabel(node: PlannerNode): string {
  return node.label?.trim() ? node.label : node.title;
}
