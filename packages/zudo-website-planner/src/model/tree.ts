import type { CollectionPage, PlannerCollection, PlannerNode, PlannerProject } from "./types.js";

export interface FlatNode {
  /** A page in the tree or a page inside a collection (which never has children or collections). */
  node: PlannerNode;
  parentId: string | null;
  depth: number;
  /** Position among siblings (among the collection's pages for a member). */
  index: number;
  /** Ids from the root to this node, inclusive. A member's ancestry includes its collection id. */
  ancestry: string[];
  /** Set for a page inside a collection: the collection's id. parentId is then the page that holds the collection. */
  collectionId?: string;
}

export interface FlatCollection {
  collection: PlannerCollection;
  /** The page the collection sits under. */
  parentId: string;
  depth: number;
  /** Position among the parent's collections. */
  index: number;
  /** Ids from the root to this collection, inclusive. */
  ancestry: string[];
}

/** Depth-first, pre-order list of every page with its tree context; a page's collection members follow its child pages. */
export function flattenTree(root: PlannerNode): FlatNode[] {
  const out: FlatNode[] = [];
  const walk = (node: PlannerNode, parentId: string | null, depth: number, index: number, ancestry: string[]) => {
    const path = [...ancestry, node.id];
    out.push({ node, parentId, depth, index, ancestry: path });
    node.children?.forEach((child, i) => walk(child, node.id, depth + 1, i, path));
    node.collections?.forEach((collection) => {
      const holder = [...path, collection.id];
      collection.pages.forEach((page, i) =>
        out.push({
          node: page,
          parentId: node.id,
          depth: depth + 2,
          index: i,
          ancestry: [...holder, page.id],
          collectionId: collection.id,
        }),
      );
    });
  };
  walk(root, null, 0, 0, []);
  return out;
}

export function indexTree(root: PlannerNode): Map<string, FlatNode> {
  return new Map(flattenTree(root).map((entry) => [entry.node.id, entry]));
}

/** Every collection in pre-order with its tree context. */
export function flattenCollections(root: PlannerNode): FlatCollection[] {
  const out: FlatCollection[] = [];
  const walk = (node: PlannerNode, depth: number, ancestry: string[]) => {
    const path = [...ancestry, node.id];
    node.children?.forEach((child) => walk(child, depth + 1, path));
    node.collections?.forEach((collection, index) =>
      out.push({ collection, parentId: node.id, depth: depth + 1, index, ancestry: [...path, collection.id] }),
    );
  };
  walk(root, 0, []);
  return out;
}

export function indexCollections(root: PlannerNode): Map<string, FlatCollection> {
  return new Map(flattenCollections(root).map((entry) => [entry.collection.id, entry]));
}

/** Finds a page by id, in the tree or inside a collection. */
export function findNode(root: PlannerNode, id: string): PlannerNode | undefined {
  if (root.id === id) return root;
  for (const collection of root.collections ?? []) {
    const member = collection.pages.find((page) => page.id === id);
    if (member) return member;
  }
  for (const child of root.children ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

export function findCollection(root: PlannerNode, id: string): PlannerCollection | undefined {
  for (const collection of root.collections ?? []) if (collection.id === id) return collection;
  for (const child of root.children ?? []) {
    const found = findCollection(child, id);
    if (found) return found;
  }
  return undefined;
}

/** True when the id names a page (in the tree or a collection) or a collection. */
export function hasSelectable(root: PlannerNode, id: string): boolean {
  return Boolean(findNode(root, id) ?? findCollection(root, id));
}

export interface ProjectStats {
  /** Real pages, including pages inside collections. */
  pages: number;
  depth: number;
  collections: number;
  /** Pages inside collections (included in pages). */
  collectionPages: number;
}

export function projectStats(project: PlannerProject): ProjectStats {
  const flat = flattenTree(project.root);
  const groups = flattenCollections(project.root);
  const depth = [...flat, ...groups].reduce((max, entry) => Math.max(max, entry.depth + 1), 0);
  return {
    pages: flat.length,
    depth,
    collections: groups.length,
    collectionPages: flat.filter((entry) => entry.collectionId !== undefined).length,
  };
}

/** Display text for compact diagrams: label when present, otherwise title. */
export function displayLabel(node: Pick<PlannerNode, "label" | "title"> | CollectionPage | PlannerCollection): string {
  return node.label?.trim() ? node.label : node.title;
}
