import { createHash, randomUUID } from "node:crypto";
import { lstat, open, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import {
  applyPagePatches,
  applySettingsChange,
  parseProject,
  ProjectValidationError,
  serializeProject,
  validateProject,
  type PagePatchInput,
  type PlannerProject,
  type ProjectSettings,
} from "../model/index.js";
import { resolveProjectFile } from "./project-files.js";

/** Strong entity tag of the exact bytes on disk. */
export const revisionOf = (text: string) => '"' + createHash("sha256").update(text).digest("hex") + '"';

export class LocalStoreError extends Error {
  override name = "LocalStoreError";
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ProjectPatch {
  pages?: PagePatchInput[];
  /** null removes the settings object. */
  settings?: ProjectSettings | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = (message = "変更内容がスキーマに一致しません。") => new LocalStoreError(422, message);

/** Checks the wire shape of a patch body before it reaches the model. */
export function parsePatch(value: unknown): ProjectPatch {
  if (!isRecord(value) || Object.keys(value).some((key) => key !== "pages" && key !== "settings")) throw invalid();
  const patch: ProjectPatch = {};
  if ("pages" in value) {
    if (!Array.isArray(value.pages)) throw invalid();
    for (const page of value.pages) if (!isRecord(page) || typeof page.id !== "string") throw invalid();
    patch.pages = value.pages as PagePatchInput[];
  }
  if ("settings" in value) {
    if (value.settings !== null && !isRecord(value.settings)) throw invalid();
    patch.settings = value.settings as ProjectSettings | null;
  }
  if (!patch.pages?.length && !("settings" in patch)) throw invalid("変更内容がありません。");
  return patch;
}

/** Sets or removes settings, keeping the field before root like the canonical layout. */
function withSettings(project: PlannerProject, settings: ProjectSettings | null): PlannerProject {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(project)) {
    if (key === "settings") continue;
    if (key === "root" && settings) out.settings = structuredClone(settings);
    out[key] = value;
  }
  if (settings && !("settings" in out)) out.settings = structuredClone(settings);
  return out as unknown as PlannerProject;
}

/**
 * Applies a patch with the model semantics: settings first (renamed props come
 * as page patches in the same request), then pages, validating the whole
 * project once. Throws ProjectValidationError without touching the input.
 */
export function applyProjectPatch(project: PlannerProject, patch: ProjectPatch): PlannerProject {
  if (!("settings" in patch)) return applyPagePatches(project, patch.pages ?? []);
  if (!patch.pages?.length) {
    if (patch.settings === null) {
      const next = withSettings(project, null);
      validateProject(next);
      return next;
    }
    return applySettingsChange(project, patch.settings!);
  }
  return applyPagePatches(withSettings(project, patch.settings ?? null), patch.pages);
}

export interface ProjectSnapshot {
  project: PlannerProject;
  rev: string;
  text: string;
  path: string;
}

/**
 * File access for the local API. Every write goes through a per-file queue,
 * checks the caller's revision, validates the full project and replaces the
 * file atomically.
 */
export function createLocalStore(projectRoot: string) {
  const queues = new Map<string, Promise<unknown>>();

  async function read(file: string): Promise<ProjectSnapshot> {
    let path: string;
    try {
      path = await resolveProjectFile(projectRoot, file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new LocalStoreError(404, file + " が見つかりません。");
      throw new LocalStoreError(403, file + " は通常のファイルではないため使用できません。");
    }
    const text = await readFile(path, "utf8");
    let project: PlannerProject;
    try {
      project = parseProject(text);
    } catch (error) {
      throw new LocalStoreError(409, file + " の内容を確認してください。" + (error instanceof Error ? " " + error.message : ""));
    }
    return { project, rev: revisionOf(text), text, path };
  }

  async function replaceFile(file: string, ifMatch: string, build: (project: PlannerProject) => PlannerProject) {
    const current = await read(file);
    if (current.rev !== ifMatch) throw new LocalStoreError(412, "ファイルが更新されました。変更を確認してください。");
    let next: PlannerProject;
    try {
      next = build(current.project);
    } catch (error) {
      if (error instanceof ProjectValidationError || error instanceof LocalStoreError) throw invalid(error.message);
      throw error;
    }
    const text = serializeProject(next);
    if (text === current.text) return { rev: current.rev, project: next };
    const mode = (await lstat(current.path)).mode & 0o777;
    const temp = join(dirname(current.path), "." + basename(current.path) + "." + randomUUID() + ".tmp");
    try {
      const handle = await open(temp, "wx", mode);
      try {
        await handle.writeFile(text);
        // Flush before the rename so a crash cannot leave an empty project file behind.
        await handle.sync();
      } finally {
        await handle.close();
      }
      // Another writer (an editor, git) may have replaced the file while we built the new text.
      const latest = await read(file);
      if (latest.rev !== current.rev || latest.path !== current.path)
        throw new LocalStoreError(412, "他の変更を検出しました。最新の内容を確認してください。");
      await rename(temp, current.path);
    } finally {
      await rm(temp, { force: true });
    }
    return { rev: revisionOf(text), project: next };
  }

  /** Runs one write at a time per file; a failed write does not block the next one. */
  function enqueue<T>(file: string, task: () => Promise<T>): Promise<T> {
    const run = (queues.get(file) ?? Promise.resolve()).then(task);
    const settled = run.catch(() => {});
    queues.set(file, settled);
    void settled.then(() => {
      if (queues.get(file) === settled) queues.delete(file);
    });
    return run;
  }

  return {
    read,
    patch(file: string, ifMatch: string, patch: ProjectPatch) {
      return enqueue(file, () => replaceFile(file, ifMatch, (project) => applyProjectPatch(project, patch)));
    },
    /** Replaces the whole project, for a validated JSON import. */
    replace(file: string, ifMatch: string, project: unknown) {
      return enqueue(file, () =>
        replaceFile(file, ifMatch, () => {
          validateProject(project);
          return project as PlannerProject;
        }),
      );
    },
  };
}

export type LocalStore = ReturnType<typeof createLocalStore>;
