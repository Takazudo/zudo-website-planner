import type { MarkDefinition, PagePatchInput, PlannerProject, ProjectPatch, ProjectSettings } from "../../model/index.js";
import { flattenCollections, flattenTree } from "../../model/index.js";

export const MARK_HISTORY_LIMIT = 50;

/** Everything about marks in a project, and nothing else, so restoring it never touches other edits. */
export interface MarksSnapshot {
  legend: MarkDefinition[] | undefined;
  /** Keys of the settings object in order, or null when the project had no settings. */
  settingsKeys: string[] | null;
  nodes: ReadonlyMap<string, string[]>;
}

/** Mark ids of every page, collection member and collection that has the field. */
export function markedNodes(project: PlannerProject): Map<string, string[]> {
  const nodes = [
    ...flattenTree(project.root).map(({ node }) => node),
    ...flattenCollections(project.root).map(({ collection }) => collection),
  ];
  return new Map(nodes.flatMap(({ id, marks }) => (marks ? [[id, marks] as const] : [])));
}

export function takeSnapshot(project: PlannerProject): MarksSnapshot {
  return {
    legend: project.settings?.marks,
    settingsKeys: project.settings ? Object.keys(project.settings) : null,
    nodes: markedNodes(project),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Current settings with the snapshot's legend, in the snapshot's key order; null when nothing is left to keep. */
function restoredSettings(current: ProjectSettings | undefined, snapshot: MarksSnapshot): ProjectSettings | null {
  const { marks: _marks, ...rest } = current ?? {};
  const values: Record<string, unknown> = snapshot.legend === undefined ? rest : { ...rest, marks: snapshot.legend };
  if (!snapshot.settingsKeys && !Object.keys(values).length) return null;
  const keys = [...new Set([...(snapshot.settingsKeys ?? []), ...Object.keys(values)])].filter((key) => key in values);
  return Object.fromEntries(keys.map((key) => [key, values[key]])) as ProjectSettings;
}

/** The single write that brings a project's marks back to a snapshot, or null when they already match. */
export function restorePatch(project: PlannerProject, snapshot: MarksSnapshot): ProjectPatch | null {
  const now = markedNodes(project);
  const pages: PagePatchInput[] = [];
  for (const id of new Set([...now.keys(), ...snapshot.nodes.keys()])) {
    const marks = snapshot.nodes.get(id);
    if (!same(now.get(id), marks)) pages.push({ id, marks: marks ?? null });
  }
  const patch: ProjectPatch = { pages };
  if (!same(project.settings?.marks, snapshot.legend)) patch.settings = restoredSettings(project.settings, snapshot);
  return pages.length || patch.settings !== undefined ? patch : null;
}

interface Step {
  before: MarksSnapshot;
  after: MarksSnapshot;
}

interface FileHistory {
  /** Changes identity when the project is replaced from disk or import, which ends the history. */
  origin: unknown;
  past: Step[];
  future: Step[];
}

/** Undo steps for mark and legend changes, per project, kept while the tab is open. */
export class MarkHistory {
  #files = new Map<string, FileHistory>();

  #for(file: string, origin: unknown): FileHistory {
    let history = this.#files.get(file);
    if (!history || history.origin !== origin) this.#files.set(file, (history = { origin, past: [], future: [] }));
    return history;
  }

  push(file: string, origin: unknown, step: Step): void {
    const history = this.#for(file, origin);
    history.past.push(step);
    if (history.past.length > MARK_HISTORY_LIMIT) history.past.shift();
    history.future = [];
  }

  /** The snapshot an undo or redo restores, if there is one. */
  peek(file: string, origin: unknown, direction: "undo" | "redo"): MarksSnapshot | undefined {
    const { past, future } = this.#for(file, origin);
    return direction === "undo" ? past.at(-1)?.before : future.at(-1)?.after;
  }

  /** Records that the snapshot from peek was restored. */
  move(file: string, origin: unknown, direction: "undo" | "redo"): void {
    const { past, future } = this.#for(file, origin);
    const [from, to] = direction === "undo" ? [past, future] : [future, past];
    const step = from.pop();
    if (step) to.push(step);
  }
}
