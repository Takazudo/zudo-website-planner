import {
  applySettingsChange,
  isSafeHttpUrl,
  propertyDefinitions,
  PROPERTY_TYPE_LABELS,
  undefinedPropertyKeys,
  type JsonValue,
  type NodeProp,
  type PlannerProject,
  type ProjectSettings,
  type PropertyDefinition,
  type PropertyType,
} from "../../model/index.js";

export { PROPERTY_TYPE_LABELS };

/** Display type of a stored property: its definition's type, or a guess for undefined keys. */
export function propertyType(def: PropertyDefinition | undefined, value: JsonValue): PropertyType {
  if (def) return def.type;
  if (isSafeHttpUrl(value)) return "url";
  return typeof value === "string" ? "text" : "json";
}

/** Short link text for a URL: its path, or the host for a site root. */
export function urlLabel(value: string): string {
  const url = new URL(value);
  return url.pathname === "/" ? url.hostname : url.pathname;
}

/** Plain text for a non-URL value. */
export function valueText(type: PropertyType, value: JsonValue): string {
  if (type === "boolean" && typeof value === "boolean") return value ? "はい" : "いいえ";
  if (typeof value === "string") return value === "" ? "（空欄）" : value;
  if (type === "json") return JSON.stringify(value, null, 2);
  return JSON.stringify(value);
}

/** Initial text for a form control editing this value. */
export function inputText(type: PropertyType, value: JsonValue | undefined, adding: boolean): string {
  if (value === undefined) return type === "boolean" ? "true" : "";
  if (type === "json") return adding && value === "" ? "" : JSON.stringify(value, null, 2);
  if (type === "boolean") return String(value === true);
  return typeof value === "string" ? value : JSON.stringify(value);
}

export type ParseResult = { ok: true; value: JsonValue } | { ok: false; message: string };

/** Converts form text to a JSON value of the given type. Type rules are checked again by the model on commit. */
export function parseInput(type: PropertyType, raw: string): ParseResult {
  switch (type) {
    case "json":
      try {
        return { ok: true, value: JSON.parse(raw) as JsonValue };
      } catch {
        return { ok: false, message: "JSON の形式を確認してください。" };
      }
    case "boolean":
      return { ok: true, value: raw === "true" };
    case "number": {
      if (!raw.trim()) return { ok: false, message: "数値を入力してください。" };
      const n = Number(raw);
      return Number.isFinite(n) ? { ok: true, value: n } : { ok: false, message: "数値を入力してください。" };
    }
    case "url":
      return raw.trim() && !isSafeHttpUrl(raw.trim())
        ? { ok: false, message: "http:// または https:// で始まる URL を入力してください。" }
        : { ok: true, value: raw.trim() };
    default:
      return { ok: true, value: raw };
  }
}

/** Returns a new props array with one entry replaced (index ≥ 0) or appended (index -1). */
export function withProp(props: readonly NodeProp[], index: number, prop: NodeProp): NodeProp[] {
  const next = props.slice();
  if (index < 0) next.push(prop);
  else next[index] = prop;
  return next;
}

export function withoutProp(props: readonly NodeProp[], index: number): NodeProp[] {
  return props.filter((_, i) => i !== index);
}

export function movedProp(props: readonly NodeProp[], index: number, delta: -1 | 1): NodeProp[] {
  const next = props.slice();
  const target = index + delta;
  if (target < 0 || target >= next.length) return next;
  next.splice(target, 0, next.splice(index, 1)[0]);
  return next;
}

/** One editable row of the property definition manager. */
export interface FieldDraft {
  /** Key the row was loaded with; absent for new rows. */
  original?: string;
  key: string;
  label: string;
  type: PropertyType;
  required: boolean;
  /** Select options, one per line. */
  options: string;
}

export function draftsFromSettings(settings: ProjectSettings | undefined): FieldDraft[] {
  return (settings?.properties ?? []).map((def) => ({
    original: def.key,
    key: def.key,
    label: def.label ?? "",
    type: def.type,
    required: def.required === true,
    options: def.type === "select" ? (def.options ?? []).join("\n") : "",
  }));
}

export type SettingsDraftResult = { ok: true; settings: ProjectSettings; renames: Record<string, string> } | { ok: false; message: string };

/** Builds settings and key renames from the manager rows, checking definition rules. */
export function settingsFromDrafts(
  base: ProjectSettings | undefined,
  rows: readonly FieldDraft[],
  allowUnknown: boolean,
): SettingsDraftResult {
  const renames: Record<string, string> = {};
  const properties: PropertyDefinition[] = rows.map((row) => {
    const def: PropertyDefinition = { key: row.key.trim(), type: row.type };
    if (row.label.trim()) def.label = row.label.trim();
    if (row.required) def.required = true;
    if (row.type === "select")
      def.options = row.options
        .split("\n")
        .map((v) => v.trim())
        .filter(Boolean);
    if (row.original !== undefined && row.original !== def.key) renames[row.original] = def.key;
    return def;
  });
  if (properties.some((def) => !def.key)) return { ok: false, message: "キーを入力してください。" };
  const settings: ProjectSettings = { ...base, allowUnknown, properties };
  try {
    propertyDefinitions(settings);
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  return { ok: true, settings, renames };
}

/**
 * Keys whose values would be left without a definition in a strict project,
 * with the pages that hold them. Empty when unknown keys are allowed.
 */
export function strictConflicts(
  project: PlannerProject,
  settings: ProjectSettings,
  renames: Readonly<Record<string, string>>,
): Map<string, string[]> {
  if (settings.allowUnknown !== false) return new Map();
  let migrated: PlannerProject;
  try {
    migrated = applySettingsChange(
      project,
      { ...settings, allowUnknown: true, properties: settings.properties?.map((d) => ({ ...d, required: false })) },
      { renames },
    );
  } catch {
    return new Map();
  }
  return undefinedPropertyKeys(migrated, settings);
}
