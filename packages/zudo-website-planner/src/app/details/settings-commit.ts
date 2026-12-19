import type { ProjectSettings } from "../../model/index.js";
import type { CommitResult, PlannerStore } from "../state/store.js";

/**
 * Commits new property settings and, on explicit request, removes the values of
 * keys that the new settings no longer define, as one validated change and one write.
 */
export function commitSettingsWithRemoval(
  store: PlannerStore,
  settings: ProjectSettings,
  renames: Readonly<Record<string, string>>,
  removeKeys: readonly string[],
): CommitResult {
  return store.commitSettings(settings, { renames, removeKeys });
}
