import type {
  ChangeSet,
  CollectionChange,
  FlatCollection,
  FlatNode,
  JsonValue,
  MarkDefinition,
  NodeProp,
  PageChange,
  ProjectSettings,
} from "../../model/index.js";
import { MARK_COLOR_LABELS } from "../marks/mark-colors.js";
import { draftKey, type PlannerStore } from "../state/store.js";

export interface ReviewField {
  label: "ノート" | "プロパティ" | "アイコン" | "マーク" | "プロパティ定義" | "マーク定義" | "定義にないキー";
  before: string;
  after: string;
}

export interface ReviewEntry {
  key: string;
  /** Page or collection id, or null for the project entry. */
  id: string | null;
  title: string;
  path: string;
  fields: ReviewField[];
}

export interface DraftEntry {
  /** Page id, or an empty string for the project note. */
  id: string;
  title: string;
  path: string;
  length: number;
}

const NONE = "なし";
const PROJECT_PATH = "プロジェクト全体";
const LIMIT = 48;

const clip = (text: string, limit = LIMIT) => (text.length > limit ? text.slice(0, limit - 1) + "…" : text);
const firstLine = (text: string) =>
  text
    .split("\n")
    .find((line) => line.trim())
    ?.trim() ?? "";

function noteSummary(body: string | undefined): string {
  if (body === undefined || body === "") return NONE;
  return body.length + " 文字 · " + clip(firstLine(body), 28);
}

function valueSummary(value: JsonValue | undefined): string {
  if (value === undefined) return NONE;
  if (typeof value === "string") return clip(value, 32);
  return clip(JSON.stringify(value), 32);
}

function propsSummary(before: NodeProp[] | undefined, after: NodeProp[] | undefined): { before: string; after: string } {
  const old = new Map((before ?? []).map((p) => [p.key, p.value] as const));
  const next = new Map((after ?? []).map((p) => [p.key, p.value] as const));
  const lines: { before: string[]; after: string[] } = { before: [], after: [] };
  const keys = [...new Set([...old.keys(), ...next.keys()])];
  for (const key of keys) {
    const a = old.get(key);
    const b = next.get(key);
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    lines.before.push(key + ": " + valueSummary(a));
    lines.after.push(key + ": " + valueSummary(b));
  }
  if (!lines.before.length) {
    // Same keys and values in a different order.
    lines.before.push((before ?? []).map((p) => p.key).join("、") || NONE);
    lines.after.push((after ?? []).map((p) => p.key).join("、") || NONE);
  }
  return { before: lines.before.join(" / "), after: lines.after.join(" / ") };
}

/** Whether a change touches a field, which then appears in before, in after or in both. */
const hasField = <T extends object>(change: { before: T; after: T }, key: keyof T) => key in change.before || key in change.after;

/** Labels of the marks a node had and has, each read from the legend of its time. */
type MarkNames = (change: PageChange | CollectionChange) => ReviewField[];

function markNames(changes: ChangeSet, current: ProjectSettings | undefined): MarkNames {
  const labels = (settings: ProjectSettings | undefined) => new Map((settings?.marks ?? []).map((mark) => [mark.id, mark.label] as const));
  const project = changes.projectChanges;
  const legendChanged = project !== undefined && hasField(project, "settings");
  const after = labels(legendChanged ? project.after.settings : current);
  const before = legendChanged ? labels(project.before.settings) : after;
  const names = (ids: string[] | undefined, legend: ReadonlyMap<string, string>) =>
    ids?.length ? ids.map((id) => legend.get(id) ?? id).join("、") : NONE;
  return (change) =>
    hasField<{ marks?: string[] }>(change, "marks")
      ? [{ label: "マーク", before: names(change.before.marks, before), after: names(change.after.marks, after) }]
      : [];
}

const noteField = (change: { before: { body?: string }; after: { body?: string } }): ReviewField => ({
  label: "ノート",
  before: noteSummary(change.before.body),
  after: noteSummary(change.after.body),
});

function pageFields(change: PageChange, marks: MarkNames): ReviewField[] {
  const fields: ReviewField[] = [];
  if (hasField(change, "body")) fields.push(noteField(change));
  if (hasField(change, "props")) fields.push({ label: "プロパティ", ...propsSummary(change.before.props, change.after.props) });
  if (hasField(change, "icon")) fields.push({ label: "アイコン", before: change.before.icon ?? NONE, after: change.after.icon ?? NONE });
  fields.push(...marks(change));
  return fields;
}

function settingsFields(before: ProjectSettings | undefined, after: ProjectSettings | undefined): ReviewField[] {
  const fields: ReviewField[] = [];
  const defs = (s: ProjectSettings | undefined) =>
    (s?.properties ?? []).map((d) => d.key + (d.required ? "*" : "") + ":" + d.type).join("、");
  if (defs(before) !== defs(after))
    fields.push({
      label: "プロパティ定義",
      before: (before?.properties?.length ?? 0) + " 件" + (before?.properties?.length ? " · " + clip(defs(before)) : ""),
      after: (after?.properties?.length ?? 0) + " 件" + (after?.properties?.length ? " · " + clip(defs(after)) : ""),
    });
  const unknown = (s: ProjectSettings | undefined) => (s?.allowUnknown === false ? "許可しない" : "許可する");
  if (unknown(before) !== unknown(after)) fields.push({ label: "定義にないキー", before: unknown(before), after: unknown(after) });
  const legend = (s: ProjectSettings | undefined) =>
    (s?.marks ?? []).map((mark: MarkDefinition) => mark.label + "（" + MARK_COLOR_LABELS[mark.color] + "）").join("、");
  const legendText = (s: ProjectSettings | undefined) => (s?.marks?.length ? s.marks.length + " 件 · " + legend(s) : NONE);
  if (legend(before) !== legend(after)) fields.push({ label: "マーク定義", before: legendText(before), after: legendText(after) });
  if (!fields.length)
    fields.push({
      label: "プロパティ定義",
      before: JSON.stringify(before ?? {}).slice(0, LIMIT),
      after: JSON.stringify(after ?? {}).slice(0, LIMIT),
    });
  return fields;
}

function projectEntry(change: NonNullable<ChangeSet["projectChanges"]>): ReviewEntry {
  const fields: ReviewField[] = [];
  if (hasField(change, "body")) fields.push(noteField(change));
  const settings = hasField(change, "settings");
  if (settings) fields.push(...settingsFields(change.before.settings, change.after.settings));
  return { key: "\u0000project", id: null, title: settings ? "プロジェクト設定" : "プロジェクト", path: PROJECT_PATH, fields };
}

/** One review entry per affected page or collection, plus one for the project itself, with before/after summaries. */
export function reviewEntries(
  changes: ChangeSet,
  index: ReadonlyMap<string, FlatNode>,
  collections: ReadonlyMap<string, FlatCollection> = new Map(),
  settings?: ProjectSettings,
): ReviewEntry[] {
  const marks = markNames(changes, settings);
  const entries: ReviewEntry[] = [];
  if (changes.projectChanges) entries.push(projectEntry(changes.projectChanges));
  for (const change of changes.pages) {
    const node = index.get(change.id)?.node;
    entries.push({ key: change.id, id: change.id, title: node?.title ?? change.id, path: change.path, fields: pageFields(change, marks) });
  }
  for (const change of changes.collections ?? [])
    entries.push({
      key: change.id,
      id: change.id,
      title: collections.get(change.id)?.collection.title ?? change.id,
      path: "コレクション",
      fields: marks(change),
    });
  return entries;
}

/** Unconfirmed Markdown drafts of the active project: the project note first, then pages in tree order. */
export function draftEntries(store: PlannerStore): DraftEntry[] {
  const drafts = store.drafts.value;
  const file = store.activeFile.value;
  const out: DraftEntry[] = [];
  const own = drafts.get(draftKey(file, ""));
  if (own !== undefined) out.push({ id: "", title: "プロジェクト", path: PROJECT_PATH, length: own.length });
  for (const [id, flat] of store.index.value) {
    const text = drafts.get(draftKey(file, id));
    if (text !== undefined) out.push({ id, title: flat.node.title, path: flat.node.path, length: text.length });
  }
  return out;
}

/** Download file name from the project name, keeping readable characters. */
export function projectFileName(name: string): string {
  const base = name
    .normalize("NFKC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\\/:*?"<>|]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/^\.+/, "")
    .slice(0, 80);
  return (base || "sitemap") + ".json";
}
