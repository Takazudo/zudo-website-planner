import { signal, type Signal } from "@takazudo/zfb/zudo-react";
import type { CollectionPage, PlannerCollection } from "../../model/index.js";
import type { PlannerStore } from "../state/store.js";

/** Member rows a collection list mounts at first; "show more" adds the same number again. */
export const MEMBER_PAGE_SIZE = 50;

export interface CollectionView {
  /** Filter text of the member list. */
  query: Signal<string>;
  /** Index of the first mounted match. */
  start: Signal<number>;
  /** Number of matching members currently mounted from start. */
  limit: Signal<number>;
}

export interface CollectionsState {
  /** Per-collection list state, kept while the tab is open so returning from a member restores it. */
  view(file: string, collectionId: string): CollectionView;
  /** A member whose row should take focus when its collection list is shown next. */
  returnTo: Signal<string | null>;
  /** A member just opened from its collection list; its details focus the way back. */
  openedFrom: Signal<string | null>;
}

const states = new WeakMap<PlannerStore, CollectionsState>();

export function collectionsState(store: PlannerStore): CollectionsState {
  const existing = states.get(store);
  if (existing) return existing;
  const views = new Map<string, CollectionView>();
  const state: CollectionsState = {
    view(file, collectionId) {
      const key = file + "\u0000" + collectionId;
      let view = views.get(key);
      if (!view) {
        view = { query: signal(""), start: signal(0), limit: signal(MEMBER_PAGE_SIZE) };
        views.set(key, view);
      }
      return view;
    },
    returnTo: signal(null),
    openedFrom: signal(null),
  };
  states.set(store, state);
  return state;
}

/** Members whose title, label or path contains the query, in collection order. */
export function filterMembers(collection: PlannerCollection, query: string): CollectionPage[] {
  const q = query.trim().toLowerCase();
  if (!q) return collection.pages;
  return collection.pages.filter(
    (page) => page.title.toLowerCase().includes(q) || page.path.toLowerCase().includes(q) || Boolean(page.label?.toLowerCase().includes(q)),
  );
}

export interface MemberWindow {
  start: number;
  limit: number;
}

/**
 * The mounted window that shows the member at a position: the current window when it already
 * does, otherwise the one page-sized block that contains it, so a far member never mounts every row before it.
 */
export function windowFor(position: number, current: MemberWindow): MemberWindow {
  if (position >= current.start && position < current.start + current.limit) return current;
  return { start: Math.floor(position / MEMBER_PAGE_SIZE) * MEMBER_PAGE_SIZE, limit: MEMBER_PAGE_SIZE };
}
