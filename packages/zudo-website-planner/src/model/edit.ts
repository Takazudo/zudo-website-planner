import type { PageFieldValues, PlannerProject } from "./types.js";
import { EDITABLE_PAGE_FIELDS } from "./types.js";
import { findNode } from "./tree.js";
import { ProjectValidationError, validateProject } from "./validate.js";

export interface PagePatch extends PageFieldValues {
  id: string;
}
/** A patch value of null for icon or body removes the field from the node. */
export type PagePatchInput = { id: string } & { [K in keyof PageFieldValues]?: PageFieldValues[K] | null };

/**
 * Returns a new validated project with the page fields replaced. The input is
 * never mutated, so a rejected edit leaves the previous valid data intact.
 */
export function applyPagePatches(project: PlannerProject, patches: readonly PagePatchInput[]): PlannerProject {
  const next = structuredClone(project);
  const seen = new Set<string>();
  for (const patch of patches) {
    const node = findNode(next.root, patch.id);
    if (!node || seen.has(patch.id)) throw new ProjectValidationError("対象のページが見つかりません → " + patch.id);
    seen.add(patch.id);
    for (const key of Object.keys(patch)) {
      if (key !== "id" && !(EDITABLE_PAGE_FIELDS as readonly string[]).includes(key))
        throw new ProjectValidationError(key + " は変更できません。");
    }
    for (const field of EDITABLE_PAGE_FIELDS) {
      if (!Object.hasOwn(patch, field)) continue;
      const value = patch[field];
      if (value === null || value === undefined) delete node[field];
      else (node as unknown as Record<string, unknown>)[field] = structuredClone(value);
    }
  }
  validateProject(next);
  return next;
}
