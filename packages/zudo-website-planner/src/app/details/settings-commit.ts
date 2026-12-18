import { applySettingsChange, removePropertyValues, type ProjectSettings } from "../../model/index.js";
import type { CommitResult, PlannerStore } from "../state/store.js";

/**
 * Commits new property settings and, on explicit request, removes the values of
 * keys that the new settings no longer define.
 *
 * The store has no single call for "remove values + change settings", so this
 * runs a dry run of the complete result first and then applies three steps that
 * are each valid on their own: settings with unknown keys allowed (migrating
 * renames), one page commit per affected page, then the final settings.
 * Manager request: an atomic store.commitSettings(settings, { renames, removeKeys }).
 */
export function commitSettingsWithRemoval(
  store: PlannerStore,
  settings: ProjectSettings,
  renames: Readonly<Record<string, string>>,
  removeKeys: readonly string[],
): CommitResult {
  if (!removeKeys.length) return store.commitSettings(settings, { renames });
  if (!store.canEdit.value) return { ok: false, message: "閲覧モードでは編集できません。" };
  const relaxed: ProjectSettings = {
    ...settings,
    allowUnknown: true,
    properties: settings.properties?.map((def) => ({ ...def, required: false })),
  };
  let cleaned;
  try {
    const migrated = applySettingsChange(store.project.value, relaxed, { renames });
    cleaned = removePropertyValues(migrated, removeKeys);
    applySettingsChange(cleaned, settings);
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  const step1 = store.commitSettings(relaxed, { renames });
  if (!step1.ok) return step1;
  const drop = new Set(removeKeys);
  for (const { node } of store.index.value.values()) {
    if (!node.props?.some((prop) => drop.has(prop.key))) continue;
    const props = node.props.filter((prop) => !drop.has(prop.key));
    const result = store.commitPage({ id: node.id, props: props.length ? props : null }, { immediate: true });
    if (!result.ok) return result;
  }
  return store.commitSettings(settings);
}
