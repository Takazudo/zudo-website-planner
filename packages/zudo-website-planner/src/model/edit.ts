import { flattenCollections, indexTree } from "./tree.js";
import type { PageFieldValues, PlannerProject, ProjectSettings } from "./types.js";
import { EDITABLE_COLLECTION_FIELDS, EDITABLE_PAGE_FIELDS } from "./types.js";
import { ProjectValidationError, validateProject } from "./validate.js";

export interface PagePatch extends PageFieldValues {
  id: string;
}
/**
 * A patch value of null for an optional field removes it from the node. The id
 * can also name a collection, where only marks can change.
 */
export type PagePatchInput = { id: string } & { [K in keyof PageFieldValues]?: PageFieldValues[K] | null };

/** Page and collection patches, new settings and/or a new project note that belong to one write. */
export interface ProjectPatch {
  pages?: PagePatchInput[];
  /** null removes the settings object. */
  settings?: ProjectSettings | null;
  /** The project note. null removes it. */
  body?: string | null;
}

/** Applies patches in place, without validating the result. */
function patchNodes(project: PlannerProject, patches: readonly PagePatchInput[]): void {
  const pages = indexTree(project.root);
  const collections = new Map(flattenCollections(project.root).map(({ collection }) => [collection.id, collection] as const));
  const seen = new Set<string>();
  for (const patch of patches) {
    const page = pages.get(patch.id)?.node;
    const node = page ?? collections.get(patch.id);
    if (!node || seen.has(patch.id)) throw new ProjectValidationError("対象のページが見つかりません → " + patch.id);
    seen.add(patch.id);
    const fields: readonly (keyof PageFieldValues)[] = page ? EDITABLE_PAGE_FIELDS : EDITABLE_COLLECTION_FIELDS;
    for (const key of Object.keys(patch)) {
      if (key !== "id" && !(fields as readonly string[]).includes(key)) throw new ProjectValidationError(key + " は変更できません。");
    }
    for (const field of fields) {
      if (!Object.hasOwn(patch, field)) continue;
      const value = patch[field];
      const target = node as unknown as Record<string, unknown>;
      if (value === null || value === undefined) delete target[field];
      else target[field] = structuredClone(value);
    }
  }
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

/** Sets or removes the project note. A new note goes right after the name. */
function withBody(project: PlannerProject, body: string | null): PlannerProject {
  const { body: old, ...rest } = project;
  if (body === null) return rest;
  if (old !== undefined) return { ...project, body };
  const entries = Object.entries(rest).flatMap((entry) => (entry[0] === "name" ? [entry, ["body", body]] : [entry]));
  return Object.fromEntries(entries) as unknown as PlannerProject;
}

/**
 * Applies settings, the project note and node patches as one change and validates the whole
 * project once, so patches can rely on the new settings. The input is never
 * mutated, so a rejected edit leaves the previous valid data intact.
 */
export function applyProjectPatch(project: PlannerProject, patch: ProjectPatch): PlannerProject {
  let next = structuredClone(project);
  if (patch.settings !== undefined) next = withSettings(next, patch.settings);
  if (patch.body !== undefined) next = withBody(next, patch.body);
  patchNodes(next, patch.pages ?? []);
  validateProject(next);
  return next;
}

/** Returns a new validated project with the page or collection fields replaced. */
export function applyPagePatches(project: PlannerProject, patches: readonly PagePatchInput[]): PlannerProject {
  return applyProjectPatch(project, { pages: [...patches] });
}
