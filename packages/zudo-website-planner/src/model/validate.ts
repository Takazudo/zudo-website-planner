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

/** One broken rule, with the JSON path of every place it concerns, for example root.children[0]. */
export interface ProjectProblem {
  message: string;
  where: string[];
}

/** Receives each broken rule. validateProject throws the first one; collectProjectProblems keeps them all. */
type Report = (message: string, ...where: string[]) => ProjectProblem;
const throwFirst: Report = (message) => {
  throw new ProjectValidationError(message);
};

/** Its where lists the fields that are missing or wrong. */
export const PROJECT_FIELDS_MESSAGE = "version: 2、name、root が必要です。";

const isText = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
// Matches the schema's key pattern, whose "." excludes line terminators.
const isKey = (value: unknown): value is string => isText(value) && value === value.trim() && !/[\n\r\u2028\u2029]/.test(value);

interface Definitions<T> {
  map: Map<string, T>;
  /** False when a definition is broken, so checks against the map would only repeat that problem. */
  usable: boolean;
}

function checkPropertyDefinitions(settings: unknown, report: Report): Definitions<PropertyDefinition> {
  const map = new Map<string, PropertyDefinition>();
  if (!isRecord(settings)) {
    report("settings はオブジェクトにしてください。", "settings");
    return { map, usable: false };
  }
  if ("allowUnknown" in settings && typeof settings.allowUnknown !== "boolean")
    report("allowUnknown は真偽値で指定してください。", "settings.allowUnknown");
  if ("properties" in settings && !Array.isArray(settings.properties)) {
    report("settings.properties は配列にしてください。", "settings.properties");
    return { map, usable: false };
  }
  let usable = true;
  const places = new Map<string, string>();
  for (const [index, field] of ((settings.properties as unknown[] | undefined) ?? []).entries()) {
    const where = `settings.properties[${index}]`;
    const broken = (message: string, ...others: string[]) => {
      usable = false;
      report(message, ...others, where);
    };
    if (!isRecord(field) || !isKey(field.key)) {
      broken("空のキー、前後に空白のあるキー、改行を含むキーは使えません。");
      continue;
    }
    const def = field as unknown as PropertyDefinition;
    if (map.has(def.key)) broken("キーが重複しています → " + def.key, places.get(def.key)!);
    if (!(PROPERTY_TYPES as readonly string[]).includes(def.type)) broken(def.key + " の型を選んでください。");
    if ("label" in def && !isText(def.label)) broken(def.key + " の表示名を確認してください。");
    if ("required" in def && typeof def.required !== "boolean") broken(def.key + " の必須設定は真偽値で指定してください。");
    if (
      def.type === "select" &&
      (!Array.isArray(def.options) || !def.options.length || !def.options.every(isText) || new Set(def.options).size !== def.options.length)
    )
      broken(def.key + " に重複しない選択肢を指定してください。");
    map.set(def.key, def);
    places.set(def.key, where);
  }
  return { map, usable };
}

/** Validates project-level property definitions and returns them keyed by property key. */
export function propertyDefinitions(settings: unknown = {}): Map<string, PropertyDefinition> {
  return checkPropertyDefinitions(settings, throwFirst).map;
}

function checkMarkDefinitions(settings: unknown, report: Report): Definitions<MarkDefinition> {
  const map = new Map<string, MarkDefinition>();
  // A settings value that is not an object is reported with the property definitions.
  if (!isRecord(settings)) return { map, usable: settings === undefined };
  const { marks } = settings;
  if (marks === undefined) return { map, usable: true };
  if (!Array.isArray(marks)) {
    report("settings.marks は配列にしてください。", "settings.marks");
    return { map, usable: false };
  }
  if (marks.length > MAX_MARKS) {
    report(`マークは${MAX_MARKS}個までです。`, "settings.marks");
    return { map, usable: false };
  }
  let usable = true;
  const ids = new Map<string, string>();
  const colors = new Map<string, string>();
  const labels = new Map<string, string>();
  for (const [index, item] of (marks as unknown[]).entries()) {
    const where = `settings.marks[${index}]`;
    const broken = (message: string, ...others: string[]) => {
      usable = false;
      report(message, ...others, where);
    };
    if (!isRecord(item) || !isText(item.id) || !ID_PATTERN.test(item.id)) {
      broken("settings.marks の id は半角英数字・ハイフン・_ で指定してください。");
      continue;
    }
    const mark = item as unknown as MarkDefinition;
    for (const key of Object.keys(mark))
      if (key !== "id" && key !== "color" && key !== "label") broken("マーク " + mark.id + " の " + key + " は使えません。");
    if (ids.has(mark.id)) broken("マークの id が重複しています → " + mark.id, ids.get(mark.id)!);
    if (!(MARK_COLORS as readonly unknown[]).includes(mark.color))
      broken("マーク " + mark.id + " の color は " + MARK_COLORS.join("、") + " から選んでください。");
    else if (colors.has(mark.color)) broken("マークの色が重複しています → " + mark.color, colors.get(mark.color)!);
    if (!isKey(mark.label) || [...mark.label].length > MAX_MARK_LABEL)
      broken("マーク " + mark.id + ` の label は前後に空白のない${MAX_MARK_LABEL}文字以内の文字列にしてください。`);
    else if (labels.has(mark.label)) broken("マークの名前が重複しています → " + mark.label, labels.get(mark.label)!);
    ids.set(mark.id, where);
    colors.set(mark.color, where);
    labels.set(mark.label, where);
    map.set(mark.id, mark);
  }
  return { map, usable };
}

/** Validates the project's marks and returns them keyed by mark id, in legend order. */
export function markDefinitions(settings: unknown = {}): Map<string, MarkDefinition> {
  return checkMarkDefinitions(settings, throwFirst).map;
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

function checkProps(
  props: unknown,
  settings: ProjectSettings,
  defs: Map<string, PropertyDefinition>,
  /** index is given only when the message cannot name the property. */
  report: (message: string, index?: number) => void,
): void {
  if (!Array.isArray(props)) {
    report("props は配列にしてください。");
    return;
  }
  const seen = new Set<string>();
  let unnamed = false;
  for (const [index, prop] of (props as unknown[]).entries()) {
    if (!isRecord(prop) || !isKey(prop.key) || !Object.hasOwn(prop, "value")) {
      report("各項目にキーと値が必要です。", index);
      if (isRecord(prop) && isKey(prop.key)) seen.add(prop.key);
      else unnamed = true;
      continue;
    }
    const { key, value } = prop as unknown as NodeProp;
    if (seen.has(key)) {
      report("キーが重複しています → " + key);
      continue;
    }
    seen.add(key);
    const def = defs.get(key);
    if (!def) {
      if (settings.allowUnknown === false) report("未定義のキーです → " + key);
      else if (!isJsonValue(value)) report(key + " の値は JSON で表せる値にしてください。");
      continue;
    }
    if (def.required && isMissing(value)) report((def.label || key) + " は必須です。");
    else if (!isValidPropertyValue(def, value) || !isJsonValue(value))
      report((def.label || key) + " の値を確認してください（" + PROPERTY_TYPE_LABELS[def.type] + "）。");
  }
  // An item without a usable key may be the required one.
  if (unnamed) return;
  for (const def of defs.values()) if (def.required && !seen.has(def.key)) report((def.label || def.key) + " は必須です。");
}

/** Validates one page's ordered props against the project settings. */
export function validateProps(
  props: unknown = [],
  settings: ProjectSettings = {},
  defs: Map<string, PropertyDefinition> = propertyDefinitions(settings),
): void {
  checkProps(props, settings, defs, (message) => throwFirst(message));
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

/** The format rules, in one pass. Every rule goes through report, which decides whether the pass goes on. */
function checkProject(value: unknown, report: Report): ValidationResult {
  const record = isRecord(value) ? value : {};
  const missing = [
    ...(record.version === 2 ? [] : ["version"]),
    ...(isText(record.name) ? [] : ["name"]),
    ...(record.root ? [] : ["root"]),
  ];
  const nothing = { pageCount: 0, depth: 0, collectionCount: 0, collectionPageCount: 0 };
  if (missing.length) report(PROJECT_FIELDS_MESSAGE, ...missing);
  // Another version has other rules, so checking it against these would only add noise.
  if (record.version !== undefined && record.version !== 2) return nothing;
  if (record.body !== undefined && typeof record.body !== "string") report("プロジェクトの body は文字列で指定してください。", "body");
  const settings = (record.settings ?? {}) as ProjectSettings;
  const defs = checkPropertyDefinitions(settings, report);
  const marks = checkMarkDefinitions(settings, report);
  if (!record.root) return nothing;

  let drawn = 0;
  let members = 0;
  let collections = 0;
  let maxDepth = 0;
  const once = new Map<string, ProjectProblem>();
  /** Reports a rule once and adds later places to the same problem. */
  const reportOnce = (rule: string, message: string, ...where: string[]) => {
    const known = once.get(rule);
    if (known) known.where.push(where[where.length - 1]);
    else once.set(rule, report(message, ...where));
  };
  // Pages, collection members and collections share one id namespace; pages and members share paths.
  const ids = new Map<string, string>();
  const paths = new Map<string, string>();
  const unique = (field: "id" | "path", seen: Map<string, string>, text: string, where: string) => {
    const first = seen.get(text);
    if (first === undefined) seen.set(text, where);
    else reportOnce(field + " " + text, field + " が重複しています → " + text, first, where);
  };
  const LIMIT = `${MAX_PAGES}ページ、${MAX_DEPTH}階層までです。`;
  /** False when the node is too deep to go into. */
  const withinLimits = (depth: number, where: string): boolean => {
    if (depth > MAX_DEPTH) {
      reportOnce("depth", LIMIT, where);
      return false;
    }
    if (drawn >= MAX_PAGES && !once.has("pages")) reportOnce("pages", LIMIT, where);
    return true;
  };

  interface Checked {
    node: Record<string, unknown>;
    /** The id, or the JSON path when the id cannot be used. */
    name: string;
    /** "title (id)" when both can be used. */
    fullName: string;
  }
  const checkCommon = (node: unknown, where: string): Checked | null => {
    const id = isRecord(node) && isText(node.id) && ID_PATTERN.test(node.id) ? node.id : null;
    if (id === null) report(where + " の id は半角英数字・ハイフン・_ で指定してください。", where);
    if (!isRecord(node)) return null;
    if (id !== null) unique("id", ids, id, where);
    const name = id ?? where;
    if (!isText(node.title)) report(name + " に title が必要です。", where);
    const fullName = id !== null && isText(node.title) ? node.title + " (" + id + ")" : name;
    for (const key of ["label", "icon", "body"] as const)
      if (key in node && typeof node[key] !== "string") report(name + " の " + key + " は文字列で指定してください。", where);
    if (typeof node.icon === "string" && !ICON_ID_PATTERN.test(node.icon))
      report(name + " の icon には zudo-icons の ID を指定するか、項目を省略してください。", where);
    if ("marks" in node) {
      const subject = fullName + " の marks";
      if (!Array.isArray(node.marks) || !node.marks.every((item) => typeof item === "string"))
        report(subject + " はマークの id の配列にしてください。", where);
      else {
        const used = new Set(node.marks as string[]);
        if (used.size !== node.marks.length) report(subject + " に同じ id が重複しています。", where);
        if (marks.usable)
          for (const mark of used)
            if (!marks.map.has(mark)) report(subject + " にある " + mark + " は settings.marks に定義されていません。", where);
      }
    }
    return { node, name, fullName };
  };
  const checkPage = ({ node, name, fullName }: Checked, where: string, member: boolean) => {
    if (!isText(node.path) || !PATH_PATTERN.test(node.path)) report(name + " の path は / で始まるサイト内パスにしてください。", where);
    else unique("path", paths, node.path, where);
    for (const key of Object.keys(node)) {
      if (member && (key === "children" || key === "collections"))
        report(
          name + " はコレクションのページです。" + key + " は持てません。下層が必要なページはコレクションの外に置いてください。",
          where,
        );
      if (!(NODE_FIELDS as readonly string[]).includes(key)) report(name + " の " + key + " は props に入れてください。", where);
    }
    if (!member)
      for (const key of ["children", "collections"] as const)
        if (key in node && !Array.isArray(node[key])) report(name + " の " + key + " は配列にしてください。", where);
    if (defs.usable)
      checkProps(node.props === undefined ? [] : node.props, settings, defs.map, (message, index) =>
        report(fullName + " — " + message, index === undefined ? where : `${where}.props[${index}]`),
      );
  };
  const visitCollection = (value: unknown, depth: number, where: string) => {
    if (!withinLimits(depth, where)) return;
    const checked = checkCommon(value, where);
    if (!checked) return;
    const { node, name } = checked;
    for (const key of Object.keys(node))
      if (!(COLLECTION_FIELDS as readonly string[]).includes(key))
        report(name + " はコレクションです。" + key + " は持てません（使える項目: " + COLLECTION_FIELDS.join("、") + "）。", where);
    drawn++;
    collections++;
    maxDepth = Math.max(maxDepth, depth);
    if (!Array.isArray(node.pages)) {
      report(name + " はコレクションです。pages にページの配列を指定してください（空でも可）。", where);
      return;
    }
    for (const [index, member] of (node.pages as unknown[]).entries()) {
      const place = where + ".pages[" + index + "]";
      if (members >= MAX_COLLECTION_PAGES && !once.has("members"))
        reportOnce("members", `コレクションのページは合計${MAX_COLLECTION_PAGES}件までです。`, place);
      if (depth + 1 > MAX_DEPTH) {
        reportOnce("depth", LIMIT, place);
        return;
      }
      const page = checkCommon(member, place);
      if (page) checkPage(page, place, true);
      members++;
      maxDepth = Math.max(maxDepth, depth + 1);
    }
  };
  const visit = (value: unknown, depth: number, where: string) => {
    if (!withinLimits(depth, where)) return;
    maxDepth = Math.max(maxDepth, depth);
    const checked = checkCommon(value, where);
    if (!checked) return;
    checkPage(checked, where, false);
    drawn++;
    const { children, collections: groups } = checked.node;
    if (Array.isArray(children)) children.forEach((child, index) => visit(child, depth + 1, where + ".children[" + index + "]"));
    if (Array.isArray(groups)) groups.forEach((group, index) => visitCollection(group, depth + 1, where + ".collections[" + index + "]"));
  };
  visit(record.root, 1, "root");
  return { pageCount: drawn - collections + members, depth: maxDepth, collectionCount: collections, collectionPageCount: members };
}

/**
 * Validates a version 2 project: structure, unique ids and paths, collections,
 * project property rules and the page and depth limits. Throws ProjectValidationError
 * for the first problem.
 */
export function validateProject(value: unknown): ValidationResult {
  return checkProject(value, throwFirst);
}

/**
 * Lists every problem that validateProject would stop at, in the same order. Problems that
 * only follow from another one are left out: broken property definitions, for example, hide
 * the property checks of every page.
 */
export function collectProjectProblems(value: unknown): ProjectProblem[] {
  const problems: ProjectProblem[] = [];
  checkProject(value, (message, ...where) => {
    const problem = { message, where };
    problems.push(problem);
    return problem;
  });
  return problems;
}

/** Narrowing helper: validates and returns the same value typed as a project. */
export function assertProject(value: unknown): PlannerProject {
  validateProject(value);
  return value as PlannerProject;
}
