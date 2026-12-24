import { readFile } from "node:fs/promises";
import {
  collectProjectProblems,
  PROJECT_FIELDS_MESSAGE,
  ProjectValidationError,
  upgradeProject,
  validateProject,
  type ProjectProblem,
} from "../model/index.js";
import { findDuplicateKeys } from "./json-check.js";
import { findProjectWarnings, type KnownIcons } from "./warnings.js";

export interface FileReport {
  file: string;
  ok: boolean;
  /** Present when ok. */
  pageCount?: number;
  depth?: number;
  collectionCount?: number;
  collectionPageCount?: number;
  errors: string[];
  /** Likely mistakes that do not make the file invalid. */
  warnings: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** Enough places to find the mistake without a line that nobody can read. */
const MAX_PLACES = 10;

function describe({ message, where }: ProjectProblem): string {
  if (message === PROJECT_FIELDS_MESSAGE) return message + "（足りないか正しくない項目: " + where.join("、") + "）";
  // Some messages already start with the only place they have.
  if (!where.length || message.startsWith(where[0] + " ")) return message;
  const rest = where.length - MAX_PLACES;
  return message + "（場所: " + where.slice(0, MAX_PLACES).join("、") + (rest > 0 ? `、ほか${rest}か所` : "") + "）";
}

function upgradedProblems(value: unknown): string[] {
  try {
    return collectProjectProblems(upgradeProject(value)).map(describe);
  } catch (error) {
    if (!(error instanceof ProjectValidationError)) throw error;
    return [error.message];
  }
}

/**
 * Validates one project file the way the planner reads it, but stricter:
 * duplicate object keys and legacy version 1 data are errors here, because
 * planner/sitemap.json is the canonical file an agent edits.
 */
export async function validateProjectFile(file: string, absolutePath: string, icons?: KnownIcons): Promise<FileReport> {
  const report: FileReport = { file, ok: false, errors: [], warnings: [] };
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
    const problems = upgradedProblems(value);
    report.errors.push(
      "旧形式（version 1）のデータです。summary・sections・type・status は version 2 では body と props に移ります。" +
        "アプリのデータ画面で読み込むと version 2 に変換できます。変換した JSON を保存してから再度検証してください。" +
        (problems.length ? `変換後の内容にも問題があります: ${problems[0]}` : "変換後の内容は検証を通ります。"),
      ...problems.slice(1).map((problem) => "変換後の内容の問題: " + problem),
    );
    return report;
  }
  report.errors.push(...collectProjectProblems(value).map(describe));
  report.warnings.push(...findProjectWarnings(value, icons).map(describe));
  if (report.errors.length) return report;
  const { pageCount, depth, collectionCount, collectionPageCount } = validateProject(value);
  return { ...report, ok: true, pageCount, depth, collectionCount, collectionPageCount };
}
