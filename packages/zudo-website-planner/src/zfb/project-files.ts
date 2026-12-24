import { lstat, readFile, realpath } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { AppConfigError, isSafeProjectFile, normalizeAppConfig, type AppConfig } from "../config/index.js";
import { parseProject, type PlannerProject } from "../model/index.js";

export const CONFIG_FILE = "planner.config.json";
export const VALIDATE_HINT = "npm run validate を実行すると、すべての問題と場所を確認できます。";

export async function readAppConfig(projectRoot: string): Promise<AppConfig> {
  let text: string;
  try {
    text = await readFile(join(projectRoot, CONFIG_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return normalizeAppConfig(undefined);
    throw new AppConfigError(
      `${CONFIG_FILE} を読めません（${(error as NodeJS.ErrnoException).code}）。通常のファイルであることと、読み取りの権限を確認してください。`,
    );
  }
  try {
    return normalizeAppConfig(JSON.parse(text));
  } catch (error) {
    throw new AppConfigError(CONFIG_FILE + ": " + (error as Error).message);
  }
}

/**
 * Resolves a configured project file inside the project root, refusing
 * traversal, symlinks and anything that is not a regular file.
 */
export async function resolveProjectFile(projectRoot: string, file: string): Promise<string> {
  if (!isSafeProjectFile(file)) throw new Error("Invalid project file");
  const root = await realpath(projectRoot);
  const absolute = join(root, ...file.split("/"));
  const rel = relative(root, absolute);
  if (!rel || rel.startsWith("..") || rel.split(sep).includes("..")) throw new Error("Invalid project file");
  const info = await lstat(absolute);
  if (!info.isFile() || info.isSymbolicLink() || (await realpath(absolute)) !== absolute) throw new Error("Invalid project file");
  return absolute;
}

async function readProjectFile(projectRoot: string, file: string): Promise<PlannerProject> {
  let text: string;
  try {
    text = await readFile(await resolveProjectFile(projectRoot, file), "utf8");
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOENT") throw new Error(`${file}: ファイルが見つかりません。`);
    throw new Error(`${file}: ` + (code ? `ファイルを読めません（${code}）。` : "通常のファイルではないため使用できません。"));
  }
  try {
    return parseProject(text);
  } catch (error) {
    throw new Error(`${file}: ` + (error instanceof SyntaxError ? "JSON として読めません: " : "") + (error as Error).message);
  }
}

/** Reads every configured project. One error names all the files that cannot be used. */
export async function readProjectFiles(
  projectRoot: string,
  files: readonly string[],
): Promise<{ file: string; project: PlannerProject }[]> {
  const results = await Promise.allSettled(files.map(async (file) => ({ file, project: await readProjectFile(projectRoot, file) })));
  const failures = results.flatMap((result) => (result.status === "rejected" ? [(result.reason as Error).message] : []));
  if (failures.length)
    throw new Error(["プロジェクトファイルを読み込めません。", ...failures.map((failure) => "  - " + failure), VALIDATE_HINT].join("\n"));
  return results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
}
