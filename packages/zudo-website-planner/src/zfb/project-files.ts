import { lstat, readFile, realpath } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { AppConfigError, isSafeProjectFile, normalizeAppConfig, type AppConfig } from "../config/index.js";
import { parseProject, type PlannerProject } from "../model/index.js";

export const CONFIG_FILE = "planner.config.json";

export async function readAppConfig(projectRoot: string): Promise<AppConfig> {
  let text: string;
  try {
    text = await readFile(join(projectRoot, CONFIG_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return normalizeAppConfig(undefined);
    throw error;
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

export async function readProjectFile(projectRoot: string, file: string): Promise<{ project: PlannerProject; text: string; path: string }> {
  const path = await resolveProjectFile(projectRoot, file);
  const text = await readFile(path, "utf8");
  return { project: parseProject(text), text, path };
}
