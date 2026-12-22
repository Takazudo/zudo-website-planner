import { MAX_COLLECTION_PAGES, MAX_DEPTH, MAX_MARK_LABEL, MAX_MARKS, MAX_PAGES } from "./limits.js";
import type { MarkDefinition, NodeProp, PlannerProject, ProjectSettings, PropertyDefinition, PropertyType } from "./types.js";
import { MARK_COLORS, PROPERTY_TYPES } from "./types.js";
import { isSafeHttpUrl } from "./url.js";

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  text: "テキスト",
  url: "URL",
  select: "選択肢",
  number: "数値",
  boolean: "真偽値",
  json: "JSON",
};

export const NODE_FIELDS = ["id", "title", "label", "icon", "path", "body", "props", "marks", "children", "collections"] as const;
export const COLLECTION_FIELDS = ["id", "title", "label", "icon", "body", "marks", "pages"] as const;
export const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
export const PATH_PATTERN = /^\/(?!\/)[^\s\\]*$/;
export const ICON_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class ProjectValidationError extends Error {
  override name = "ProjectValidationError";
}

const fail = (message: string): never => {
  throw new ProjectValidationError(message);
};
const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
// Matches the schema's key pattern, whose "." excludes line terminators.
const isKey = (value: unknown): value is string => isText(value) && value === value.trim() && !/[\n\r\u2028\u2029]/.test(value);

/** Validates project-level property definitions and returns them keyed by property key. */
export function propertyDefinitions(settings: unknown = {}): Map<string, PropertyDefinition> {
  if (!isRecord(settings)) fail("settings はオブジェクトにしてください。");
  const record = settings as Record<string, unknown>;
  if ("allowUnknown" in record && typeof record.allowUnknown !== "boolean") fail("allowUnknown は真偽値で指定してください。");
  if ("properties" in record && !Array.isArray(record.properties)) fail("settings.properties は配列にしてください。");
  const map = new Map<string, PropertyDefinition>();
  for (const field of (record.properties as unknown[] | undefined) ?? []) {
    if (!isRecord(field) || !isKey(field.key)) fail("空のキー、前後に空白のあるキー、改行を含むキーは使えません。");
    const def = field as unknown as PropertyDefinition;
    if (map.has(def.key)) fail("キーが重複しています → " + def.key);
    if (!(PROPERTY_TYPES as readonly string[]).includes(def.type)) fail(def.key + " の型を選んでください。");
    if ("label" in def && !isText(def.label)) fail(def.key + " の表示名を確認してください。");
    if ("required" in def && typeof def.required !== "boolean") fail(def.key + " の必須設定は真偽値で指定してください。");
    if (
      def.type === "select" &&
      (!Array.isArray(def.options) || !def.options.length || !def.options.every(isText) || new Set(def.options).size !== def.options.length)
    )
      fail(def.key + " に重複しない選択肢を指定してください。");
    map.set(def.key, def);
  }
  return map;
}

/** Validates the project's marks and returns them keyed by mark id, in legend order. */
export function markDefinitions(settings: unknown = {}): Map<string, MarkDefinition> {
  const map = new Map<string, MarkDefinition>();
  const marks = isRecord(settings) ? settings.marks : undefined;
  if (marks === undefined) return map;
  if (!Array.isArray(marks)) fail("settings.marks は配列にしてください。");
  const list = marks as unknown[];
  if (list.length > MAX_MARKS) fail(`マークは${MAX_MARKS}個までです。`);
  const colors = new Set<string>();
  const labels = new Set<string>();
  for (const item of list) {
    if (!isRecord(item) || !isText(item.id) || !ID_PATTERN.test(item.id))
      fail("settings.marks の id は半角英数字・ハイフン・_ で指定してください。");
    const mark = item as unknown as MarkDefinition;
    for (const key of Object.keys(mark))
      if (key !== "id" && key !== "color" && key !== "label") fail("マーク " + mark.id + " の " + key + " は使えません。");
    if (map.has(mark.id)) fail("マークの id が重複しています → " + mark.id);
    if (!(MARK_COLORS as readonly unknown[]).includes(mark.color))
      fail("マーク " + mark.id + " の color は " + MARK_COLORS.join("、") + " から選んでください。");
    if (colors.has(mark.color)) fail("マークの色が重複しています → " + mark.color);
    if (!isKey(mark.label) || [...mark.label].length > MAX_MARK_LABEL)
      fail("マーク " + mark.id + ` の label は前後に空白のない${MAX_MARK_LABEL}文字以内の文字列にしてください。`);
    if (labels.has(mark.label)) fail("マークの名前が重複しています → " + mark.label);
    colors.add(mark.color);
    labels.add(mark.label);
    map.set(mark.id, mark);
  }
  return map;
}

/** True when the value satisfies a property definition's type rule. */
export function isValidPropertyValue(def: PropertyDefinition, value: unknown): boolean {
  switch (def.type) {
    case "text":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "select":
      return typeof value === "string" && (def.options ?? []).includes(value);
    case "url":
      return isSafeHttpUrl(value);
    case "json":
      return value !== undefined;
  }
}

const isMissing = (value: unknown) => value === null || (typeof value === "string" && !value.trim());

/** Validates one page's ordered props against the project settings. */
export function validateProps(
  props: unknown = [],
  settings: ProjectSettings = {},
  defs: Map<string, PropertyDefinition> = propertyDefinitions(settings),
): void {
  if (!Array.isArray(props)) fail("props は配列にしてください。");
  const seen = new Set<string>();
  for (const prop of props as unknown[]) {
    if (!isRecord(prop) || !isKey(prop.key) || !Object.hasOwn(prop, "value")) fail("各項目にキーと値が必要です。");
    const { key, value } = prop as unknown as NodeProp;
    if (seen.has(key)) fail("キーが重複しています → " + key);
    seen.add(key);
    const def = defs.get(key);
    if (!def) {
      if (settings.allowUnknown === false) fail("未定義のキーです → " + key);
      if (!isJsonValue(value)) fail(key + " の値は JSON で表せる値にしてください。");
      continue;
    }
    if (def.required && isMissing(value)) fail((def.label || key) + " は必須です。");
    if (!isValidPropertyValue(def, value) || !isJsonValue(value))
      fail((def.label || key) + " の値を確認してください（" + PROPERTY_TYPE_LABELS[def.type] + "）。");
  }
  for (const def of defs.values()) if (def.required && !seen.has(def.key)) fail((def.label || def.key) + " は必須です。");
}

/** JSON-representable data: rejects NaN, Infinity, undefined, functions and class instances. */
export function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => isJsonValue(item, depth + 1));
  if (isRecord(value)) {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(value).every((item) => isJsonValue(item, depth + 1));
  }
  return false;
}

export interface ValidationResult {
  /** Real pages: pages in the tree plus pages inside collections. Collection nodes are not pages. */
  pageCount: number;
  depth: number;
  /** Collection nodes. */
  collectionCount: number;
  /** Pages inside collections (included in pageCount). */
  collectionPageCount: number;
}

/**
 * Validates a version 2 project: structure, unique ids and paths, collections,
 * project property rules and the page and depth limits. Throws ProjectValidationError.
 */
export function validateProject(value: unknown): ValidationResult {
  if (!isRecord(value) || value.version !== 2 || !isText(value.name) || !value.root) fail("version: 2、name、root が必要です。");
  const project = value as unknown as PlannerProject;
  if (project.body !== undefined && typeof project.body !== "string") fail("プロジェクトの body は文字列で指定してください。");
  const settings = (project.settings ?? {}) as ProjectSettings;
  const defs = propertyDefinitions(settings);
  const marks = markDefinitions(settings);
  // Pages, collection members and collections share one id namespace; pages and members share paths.
  const ids = new Set<string>();
  const paths = new Set<string>();
  let drawn = 0;
  let members = 0;
  let collections = 0;
  let maxDepth = 0;
  const limit = () => fail(`${MAX_PAGES}ページ、${MAX_DEPTH}階層までです。`);
  const checkId = (node: unknown, where: string): Record<string, unknown> & { id: string } => {
    if (!isRecord(node) || !isText(node.id) || !ID_PATTERN.test(node.id))
      fail(where + " の id は半角英数字・ハイフン・_ で指定してください。");
    const n = node as Record<string, unknown> & { id: string };
    if (ids.has(n.id)) fail("id が重複しています → " + n.id);
    if (!isText(n.title)) fail(n.id + " に title が必要です。");
    for (const key of ["label", "icon", "body"] as const)
      if (key in n && typeof n[key] !== "string") fail(n.id + " の " + key + " は文字列で指定してください。");
    if ("icon" in n && !ICON_ID_PATTERN.test(n.icon as string))
      fail(n.id + " の icon には zudo-icons の ID を指定するか、項目を省略してください。");
    if ("marks" in n) {
      const where = n.title + " (" + n.id + ") の marks";
      if (!Array.isArray(n.marks) || !n.marks.every((id) => typeof id === "string")) fail(where + " はマークの id の配列にしてください。");
      const used = n.marks as string[];
      if (new Set(used).size !== used.length) fail(where + " に同じ id が重複しています。");
      for (const id of used) if (!marks.has(id)) fail(where + " にある " + id + " は settings.marks に定義されていません。");
    }
    return n;
  };
  const checkPage = (n: Record<string, unknown> & { id: string }, member: boolean) => {
    if (!isText(n.path) || !PATH_PATTERN.test(n.path)) fail(n.id + " の path は / で始まるサイト内パスにしてください。");
    if (paths.has(n.path as string)) fail("path が重複しています → " + n.path);
    for (const key of Object.keys(n)) {
      if (member && (key === "children" || key === "collections"))
        fail(n.id + " はコレクションのページです。" + key + " は持てません。下層が必要なページはコレクションの外に置いてください。");
      if (!(NODE_FIELDS as readonly string[]).includes(key)) fail(n.id + " の " + key + " は props に入れてください。");
    }
    if ("children" in n && !Array.isArray(n.children)) fail(n.id + " の children は配列にしてください。");
    if ("collections" in n && !Array.isArray(n.collections)) fail(n.id + " の collections は配列にしてください。");
    try {
      validateProps(n.props, settings, defs);
    } catch (error) {
      fail(n.title + " (" + n.id + ") — " + (error as Error).message);
    }
    ids.add(n.id);
    paths.add(n.path as string);
  };
  const visitCollection = (node: unknown, depth: number, where: string) => {
    if (depth > MAX_DEPTH || drawn >= MAX_PAGES) limit();
    const c = checkId(node, where);
    for (const key of Object.keys(c))
      if (!(COLLECTION_FIELDS as readonly string[]).includes(key))
        fail(c.id + " はコレクションです。" + key + " は持てません（使える項目: " + COLLECTION_FIELDS.join("、") + "）。");
    if (!Array.isArray(c.pages)) fail(c.id + " はコレクションです。pages にページの配列を指定してください（空でも可）。");
    ids.add(c.id);
    drawn++;
    collections++;
    maxDepth = Math.max(maxDepth, depth);
    (c.pages as unknown[]).forEach((member, index) => {
      if (members >= MAX_COLLECTION_PAGES) fail(`コレクションのページは合計${MAX_COLLECTION_PAGES}件までです。`);
      if (depth + 1 > MAX_DEPTH) limit();
      checkPage(checkId(member, where + ".pages[" + index + "]"), true);
      members++;
      maxDepth = Math.max(maxDepth, depth + 1);
    });
  };
  const visit = (node: unknown, depth: number, where: string) => {
    if (depth > MAX_DEPTH || drawn >= MAX_PAGES) limit();
    maxDepth = Math.max(maxDepth, depth);
    const n = checkId(node, where);
    checkPage(n, false);
    drawn++;
    ((n.children as unknown[] | undefined) ?? []).forEach((child, index) => visit(child, depth + 1, where + ".children[" + index + "]"));
    ((n.collections as unknown[] | undefined) ?? []).forEach((collection, index) =>
      visitCollection(collection, depth + 1, where + ".collections[" + index + "]"),
    );
  };
  visit(project.root, 1, "root");
  return { pageCount: drawn - collections + members, depth: maxDepth, collectionCount: collections, collectionPageCount: members };
}

/** Narrowing helper: validates and returns the same value typed as a project. */
export function assertProject(value: unknown): PlannerProject {
  validateProject(value);
  return value as PlannerProject;
}
