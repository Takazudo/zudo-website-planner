import { batch, computed, signal, type ReadonlySignal, type Signal } from "@takazudo/zfb/zudo-react";
import {
  flattenCollections,
  flattenTree,
  type MarkDefinition,
  type PagePatchInput,
  type PlannerCollection,
  type PlannerNode,
  type ProjectPatch,
  type ProjectSettings,
} from "../../model/index.js";
import { formatCount } from "../collections/collection-glyph.js";
import { openDialog } from "../details/details-state.js";
import { mapState, SPREAD_MEMBER_LIMIT } from "../map/map-state.js";
import { readStored, writeStored } from "../state/storage.js";
import type { CommitResult, PlannerStore, ProjectRecord } from "../state/store.js";
import { treeState } from "../tree/tree-state.js";
import { markedNodes, MarkHistory, restorePatch, takeSnapshot } from "./mark-history.js";

/** Whether all, some or none of the given nodes have a mark. Values of aria-checked. */
export type MarkPresence = "true" | "mixed" | "false";

export interface MarkToast {
  /** Changes with every message, so a repeated text is announced and timed again. */
  key: number;
  text: string;
  undo: boolean;
}

export type LegendView = "list" | "edit" | "add";

export interface MarksState {
  /** The project's marks in display order. */
  legend: ReadonlySignal<readonly MarkDefinition[]>;
  /** Mark ids of every marked page, collection member and collection. */
  marked: ReadonlySignal<ReadonlyMap<string, readonly string[]>>;
  countOf(markId: string): number;
  marksOf(id: string): MarkDefinition[];
  /** Marks whose color the map leaves out. A display preference of this browser, kept per project and never saved to it. */
  hiddenOnMap: ReadonlySignal<ReadonlySet<string>>;
  toggleOnMap(markId: string): void;
  /** The marks of a node that the map colors. */
  mapMarksOf(id: string): MarkDefinition[];
  /** Marks the map colors on the nodes below a folded page or inside a gathered collection, with the number of those nodes. */
  hiddenMarks(node: PlannerNode | PlannerCollection, shown?: number): { marks: MarkDefinition[]; count: number };

  /** Highlighted marks. Session state, never saved. */
  highlight: ReadonlySignal<ReadonlySet<string>>;
  toggleHighlight(markId: string): void;
  clearHighlight(): void;
  /** Nodes with a highlighted mark, folded away or not. Only those in the branch while the map is narrowed. */
  matches: ReadonlySignal<readonly string[]>;
  /** How many more nodes match outside the branch the map is narrowed to. */
  outsideMatches: ReadonlySignal<number>;
  /** How many matches the map does not draw now. */
  hiddenMatches: ReadonlySignal<number>;
  /** Matches past the tile limit of their collection: the map never draws them. */
  undrawableMatches: ReadonlySignal<number>;
  /** Drawn nodes that stay full while highlighting: matches, and the nodes that hold a folded match. Null when off. */
  lit: ReadonlySignal<ReadonlySet<string> | null>;
  /** Unfolds the map down to every match. */
  openMatches(): void;

  /** The 範囲選択 tool: dragging draws a selection box instead of panning. */
  boxTool: Signal<boolean>;
  /** Something was chosen while the tool is on, so a single node also gets the bulk bar. */
  picked: Signal<boolean>;
  /** A click on a node on the map or in the tree: modifiers toggle it, a plain click selects only it. */
  pick(id: string, event: Pick<MouseEvent, "shiftKey" | "metaKey" | "ctrlKey">): void;
  /** Applies the ids of a finished selection box. */
  pickBox(ids: Iterable<string>, add: boolean): void;
  clearSelection(): void;
  /** Collections that hold a selected page. */
  holders: ReadonlySignal<ReadonlySet<string>>;
  /** Descendants of the selected nodes that are not selected yet, folded pages and collection members included. */
  below: ReadonlySignal<readonly string[]>;

  presence(markId: string, ids: Iterable<string>): MarkPresence;
  /** Removes the mark when every node has it, otherwise adds it where it is missing. */
  toggleMark(markId: string, ids: Iterable<string>): void;
  /** Replaces the legend. A mark that is left out also leaves every node, in the same write. */
  saveLegend(legend: readonly MarkDefinition[], message: string): CommitResult;
  /** Whether undo or redo has something to restore. Not reactive. */
  canStep(direction: "undo" | "redo"): boolean;
  undo(): boolean;
  redo(): boolean;
  /** Text such as 「6 ページ」, or 「6 件」 when a collection is among them. */
  countText(ids: Iterable<string>): string;

  toast: Signal<MarkToast | null>;
  legendDialog: Signal<number>;
  legendView: Signal<LegendView>;
  openLegend(view?: LegendView): void;
}

export const HIDDEN_MARKS_KEY = "hidden-marks:v1";

/** Accepts stored data of any shape and keeps only lists of mark ids by project file. */
function readHiddenMarks(): ReadonlyMap<string, readonly string[]> {
  const raw = readStored(HIDDEN_MARKS_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return new Map();
  return new Map(
    Object.entries(raw).flatMap(([file, ids]) =>
      Array.isArray(ids) ? [[file, ids.filter((id): id is string => typeof id === "string")] as const] : [],
    ),
  );
}

const NO_MARKS: readonly MarkDefinition[] = [];
const states = new WeakMap<PlannerStore, MarksState>();

export function marksState(store: PlannerStore): MarksState {
  const existing = states.get(store);
  if (existing) return existing;
  const map = mapState(store);
  const tree = treeState(store);
  const history = new MarkHistory();
  const legend = computed(() => store.project.value.settings?.marks ?? NO_MARKS);
  const marked = computed<ReadonlyMap<string, readonly string[]>>(() => markedNodes(store.project.value));
  const counts = computed(() => {
    const out = new Map<string, number>();
    for (const ids of marked.value.values()) for (const id of ids) out.set(id, (out.get(id) ?? 0) + 1);
    return out;
  });
  const entryOf = (id: string) => store.index.value.get(id) ?? store.collections.value.get(id);

  const hiddenByFile = signal(readHiddenMarks());
  const hiddenOnMap = computed<ReadonlySet<string>>(() => {
    const ids = hiddenByFile.value.get(store.activeFile.value) ?? [];
    return new Set(legend.value.filter(({ id }) => ids.includes(id)).map(({ id }) => id));
  });

  // Mark ids mean something only in their own project, so the highlight is kept with its file.
  const highlighted = signal<{ file: string; ids: ReadonlySet<string> }>({ file: "", ids: new Set() });
  const highlight = computed<ReadonlySet<string>>(() => {
    const { file, ids } = highlighted.value;
    return new Set(file === store.activeFile.value ? legend.value.filter(({ id }) => ids.has(id)).map(({ id }) => id) : []);
  });
  const allMatches = computed(() => {
    const on = highlight.value;
    return on.size ? [...marked.value].filter(([, ids]) => ids.some((id) => on.has(id))).map(([id]) => id) : [];
  });
  const matches = computed(() => {
    if (!tree.narrowed.value) return allMatches.value;
    const branch = tree.root.value.id;
    return allMatches.value.filter((id) => entryOf(id)?.ancestry.includes(branch));
  });
  const undrawable = computed(
    () =>
      new Set(
        [...store.collections.value.values()].flatMap(({ collection }) => collection.pages.slice(SPREAD_MEMBER_LIMIT).map(({ id }) => id)),
      ),
  );
  const undrawableMatches = computed(() => matches.value.filter((id) => undrawable.value.has(id)).length);
  const hiddenMatches = computed(() => matches.value.filter((id) => !map.drawn.value.has(id) && !undrawable.value.has(id)).length);
  const lit = computed<ReadonlySet<string> | null>(() => {
    if (!highlight.value.size) return null;
    const out = new Set<string>();
    for (const id of matches.value) {
      const nearest = entryOf(id)?.ancestry.findLast((a) => map.drawn.value.has(a));
      if (nearest) out.add(nearest);
    }
    return out;
  });

  const boxTool = signal(false);
  const picked = signal(false);
  const toast = signal<MarkToast | null>(null);
  const legendDialog = signal(0);
  const legendView = signal<LegendView>("list");
  let toastKey = 0;
  const say = (text: string, undo = false) => {
    toast.value = { key: ++toastKey, text, undo };
  };

  const originOf = ({ imported, baseline }: ProjectRecord) => imported ?? baseline;
  const commit = (patch: ProjectPatch, message: string): CommitResult => {
    const { file, current } = store.record.value;
    const origin = originOf(store.record.value);
    const before = takeSnapshot(current);
    const result = store.commitPatch(patch, { immediate: true });
    if (result.ok) {
      history.push(file, origin, { before, after: takeSnapshot(store.record.value.current) });
      say(message, true);
    }
    return result;
  };
  const step = (direction: "undo" | "redo", message: string): boolean => {
    if (!store.canEdit.value) return false;
    const { file, current } = store.record.value;
    const origin = originOf(store.record.value);
    const snapshot = history.peek(file, origin, direction);
    if (!snapshot) return false;
    const patch = restorePatch(current, snapshot);
    const result = patch ? store.commitPatch(patch, { immediate: true }) : { ok: true as const };
    if (result.ok) {
      history.move(file, origin, direction);
      say(message);
    } else say(result.message);
    return true;
  };

  const state: MarksState = {
    legend,
    marked,
    countOf: (markId) => counts.value.get(markId) ?? 0,
    marksOf(id) {
      const ids = marked.value.get(id);
      return ids ? legend.value.filter((mark) => ids.includes(mark.id)) : [];
    },
    hiddenOnMap,
    toggleOnMap(markId) {
      const ids = new Set(hiddenOnMap.value);
      if (!ids.delete(markId)) ids.add(markId);
      const next = new Map(hiddenByFile.value);
      if (ids.size) next.set(store.activeFile.value, [...ids]);
      else next.delete(store.activeFile.value);
      hiddenByFile.value = next;
      writeStored(HIDDEN_MARKS_KEY, next.size ? Object.fromEntries(next) : undefined);
    },
    mapMarksOf: (id) => state.marksOf(id).filter((mark) => !hiddenOnMap.value.has(mark.id)),
    hiddenMarks(node, shown = 0) {
      const inside =
        "pages" in node
          ? node.pages.slice(shown)
          : [...flattenTree(node).map((entry) => entry.node), ...flattenCollections(node).map((entry) => entry.collection)];
      const colored = legend.value.filter(({ id }) => !hiddenOnMap.value.has(id));
      const used = inside.filter((other) => other !== node && colored.some(({ id }) => other.marks?.includes(id)));
      return { marks: colored.filter(({ id }) => used.some((other) => other.marks!.includes(id))), count: used.length };
    },

    highlight,
    toggleHighlight(markId) {
      const ids = new Set(highlight.value);
      if (!ids.delete(markId)) ids.add(markId);
      highlighted.value = { file: store.activeFile.value, ids };
    },
    clearHighlight() {
      highlighted.value = { file: "", ids: new Set() };
    },
    matches,
    outsideMatches: computed(() => allMatches.value.length - matches.value.length),
    hiddenMatches,
    undrawableMatches,
    lit,
    openMatches() {
      const closed = new Set(map.closed.value);
      const spread = new Set(map.spread.value);
      for (const id of matches.value) {
        for (const above of entryOf(id)?.ancestry.slice(0, -1) ?? []) {
          closed.delete(above);
          if (store.collections.value.has(above)) spread.add(above);
        }
      }
      map.autoFit = true;
      map.showAll = true;
      batch(() => {
        map.setClosed(closed);
        map.setSpread(spread);
      });
    },

    boxTool,
    picked,
    pick(id, event) {
      const current = store.selection.value;
      batch(() => {
        picked.value = true;
        if (!store.canEdit.value || !(event.shiftKey || event.metaKey || event.ctrlKey)) store.select(id);
        else if (!current.has(id)) store.selectMany([...current, id], id);
        else if (current.size > 1) {
          const rest = [...current].filter((other) => other !== id);
          store.selectMany(rest, store.selectedId.value === id ? rest.at(-1) : undefined);
        }
      });
    },
    pickBox(ids, add) {
      const next = new Set([...(add ? store.selection.value : []), ...ids]);
      if (!next.size) {
        state.clearSelection();
        return;
      }
      batch(() => {
        picked.value = true;
        store.selectMany(next);
      });
    },
    clearSelection() {
      const id = store.selectedId.value;
      const folded = entryOf(id)
        ?.ancestry.slice(0, -1)
        .find((above) => map.closed.value.has(above));
      batch(() => {
        picked.value = false;
        // Like folding a branch with one page selected, this never leaves a selection the map does not show.
        store.select(folded ?? id);
      });
    },
    holders: computed(() => {
      const ids = [...store.selection.value].map((id) => store.index.value.get(id)?.collectionId);
      return new Set(ids.filter((id) => id !== undefined));
    }),
    below: computed(() => {
      const chosen = store.selection.value;
      return [...store.index.value, ...store.collections.value]
        .filter(([id, { ancestry }]) => !chosen.has(id) && ancestry.some((above) => chosen.has(above)))
        .map(([id]) => id);
    }),

    presence(markId, ids) {
      let all = 0;
      let having = 0;
      for (const id of ids) {
        all++;
        if (marked.value.get(id)?.includes(markId)) having++;
      }
      return having === 0 ? "false" : having === all ? "true" : "mixed";
    },
    toggleMark(markId, ids) {
      const mark = legend.value.find(({ id }) => id === markId);
      if (!mark) return;
      const all = [...ids];
      const remove = state.presence(markId, all) === "true";
      const targets = remove ? all : all.filter((id) => !marked.value.get(id)?.includes(markId));
      const pages = targets.map((id): PagePatchInput => {
        const now = marked.value.get(id) ?? [];
        const next = legend.value.map((m) => m.id).filter((m) => (m === markId ? !remove : now.includes(m)));
        return { id, marks: next.length ? next : null };
      });
      const result = commit(
        { pages },
        state.countText(targets) +
          (remove ? "から" : "に") +
          "「" +
          mark.label +
          "」を" +
          (remove ? "外しました" : hiddenOnMap.value.has(markId) ? "付けました（マップでは色を非表示）" : "付けました"),
      );
      if (!result.ok) say(result.message);
    },
    saveLegend(next, message) {
      const settings = store.project.value.settings;
      if (JSON.stringify(next) === JSON.stringify(legend.value)) return { ok: true };
      const kept = new Set(next.map(({ id }) => id));
      const pages: PagePatchInput[] = [];
      for (const [id, ids] of marked.value) {
        const rest = ids.filter((markId) => kept.has(markId));
        if (rest.length !== ids.length) pages.push({ id, marks: rest.length ? rest : null });
      }
      const { marks: _marks, ...others } = settings ?? {};
      let value: ProjectSettings | null = next.length ? { ...settings, marks: next.map((mark) => ({ ...mark })) } : others;
      // A project that was loaded without settings gets back to exactly that.
      if (!Object.keys(value).length && !store.record.value.baseline.settings) value = null;
      return commit({ settings: value, pages }, message);
    },
    canStep: (direction) => history.peek(store.activeFile.value, originOf(store.record.value), direction) !== undefined,
    undo: () => step("undo", "元に戻しました"),
    redo: () => step("redo", "やり直しました"),
    countText(ids) {
      const list = [...ids];
      return formatCount(list.length) + (list.some((id) => store.collections.value.has(id)) ? " 件" : " ページ");
    },

    toast,
    legendDialog,
    legendView,
    openLegend(view = "list") {
      legendView.value = view;
      openDialog(legendDialog);
    },
  };
  states.set(store, state);
  return state;
}
