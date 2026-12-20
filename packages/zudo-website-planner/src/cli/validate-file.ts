import { readFile } from "node:fs/promises";
import { parseProject, upgradeProject, validateProject, ProjectValidationError } from "../model/index.js";
import { findDuplicateKeys } from "./json-check.js";

export interface FileReport {
  file: string;
  ok: boolean;
  /** Present when ok. */
  pageCount?: number;
  depth?: number;
  collectionCount?: number;
  collectionPageCount?: number;
  errors: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

interface Located {
  where: string;
  id: string;
  path: unknown;
}

/** Every node that has a string id, with its JSON path. */
function nodeLocations(project: unknown): Located[] {
  const out: Located[] = [];
  const visit = (node: unknown, where: string, depth: number) => {
    if (!isRecord(node) || depth > 64) return;
    if (typeof node.id === "string") out.push({ where, id: node.id, path: node.path });
    if (Array.isArray(node.children)) node.children.forEach((child, index) => visit(child, `${where}.children[${index}]`, depth + 1));
    if (Array.isArray(node.collections))
      node.collections.forEach((collection, index) => visit(collection, `${where}.collections[${index}]`, depth + 1));
    if (Array.isArray(node.pages)) node.pages.forEach((page, index) => visit(page, `${where}.pages[${index}]`, depth + 1));
  };
  if (isRecord(project)) visit(project.root, "root", 0);
  return out;
}

/** Points a validator message at the JSON path of the node it names. */
export function locateValidationError(project: unknown, message: string): string[] {
  const nodes = nodeLocations(project);
  if (/(^|\s)root(\.(children|collections|pages)\[\d+\])*\s/.test(message)) return [];
  const duplicateId = /^id が重複しています → (.+)$/.exec(message);
  if (duplicateId) return nodes.filter((n) => n.id === duplicateId[1]).map((n) => n.where);
  const duplicatePath = /^path が重複しています → (.+)$/.exec(message);
  if (duplicatePath) return nodes.filter((n) => n.path === duplicatePath[1]).map((n) => n.where);
  const named = /^.* \(([A-Za-z0-9_-]+)\) — /.exec(message) ?? /^([A-Za-z0-9_-]+) (?:(?:に|の) |はコレクション)/.exec(message);
  if (named) {
    const hit = nodes.filter((n) => n.id === named[1]);
    // Duplicate ids are reported separately; a validator message names the node visited last.
    if (hit.length) return [hit[hit.length - 1].where];
  }
  return [];
}

/**
 * Validates one project file the way the planner reads it, but stricter:
 * duplicate object keys and legacy version 1 data are errors here, because
 * planner/sitemap.json is the canonical file an agent edits.
 */
export async function validateProjectFile(file: string, absolutePath: string): Promise<FileReport> {
  const report: FileReport = { file, ok: false, errors: [] };
  let text: string;
  try {
    text = await readFile(absolutePath, "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    report.errors.push(
      code === "ENOENT" ? "ファイルが見つかりません。" : "ファイルを読めません（" + (code ?? (error as Error).message) + "）。",
    );
    return report;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    report.errors.push("JSON として読めません: " + (error as Error).message);
    return report;
  }
  for (const dup of findDuplicateKeys(text))
    report.errors.push(
      `キー "${dup.key}" が同じオブジェクト内で重複しています（${dup.path || "最上位"}、${dup.line}行${dup.column}列）。後の値だけが使われるため、1つにまとめてください。`,
    );
  if (isRecord(value) && value.version === 1) {
    let hint: string;
    try {
      validateProject(upgradeProject(value));
      hint = "変換後の内容は検証を通ります。";
    } catch (error) {
      hint = "変換後の内容にも問題があります: " + (error as Error).message;
    }
    report.errors.push(
      "旧形式（version 1）のデータです。summary・sections・type・status は version 2 では body と props に移ります。" +
        "アプリのデータ画面で読み込むと version 2 に変換できます。変換した JSON を保存してから再度検証してください。" +
        hint,
    );
    return report;
  }
  if (report.errors.length) return report;
  try {
    const project = parseProject(text);
    const result = validateProject(project);
    report.ok = true;
    report.pageCount = result.pageCount;
    report.depth = result.depth;
    report.collectionCount = result.collectionCount;
    report.collectionPageCount = result.collectionPageCount;
  } catch (error) {
    if (!(error instanceof ProjectValidationError)) throw error;
    const where = locateValidationError(value, error.message);
    report.errors.push(error.message + (where.length ? "（場所: " + where.join("、") + "）" : ""));
  }
  return report;
}
