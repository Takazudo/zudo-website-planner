/**
 * Application settings (planner.config.json). These are app defaults and
 * editing permissions, kept apart from sitemap content and from personal
 * browser preferences.
 */
export type ViewMode = "read" | "edit";
export type EditorFontFamily = "mono" | "sans" | "serif";
export type EditorSpacing = "compact" | "regular" | "spacious";
export const AUTOSAVE_DELAYS = [1, 3, 10, 30] as const;
export type AutosaveDelay = (typeof AUTOSAVE_DELAYS)[number];

export interface EditorPreferences {
  family: EditorFontFamily;
  size: number;
  height: number;
  spacing: EditorSpacing;
  numbers: boolean;
  wrap: boolean;
  hanging: boolean;
  bar: boolean;
  spell: boolean;
  vim: boolean;
  /** Local autosave idle delay in seconds. */
  delay: AutosaveDelay;
}

export interface ProjectFileConfig {
  /** Project-relative JSON file, for example planner/sitemap.json. */
  file: string;
}

export interface AppConfig {
  allowEdit: boolean;
  localMode: ViewMode;
  publishedMode: ViewMode;
  icons: { enabled: boolean; family: string };
  editor: EditorPreferences;
  projects: ProjectFileConfig[];
}

export const BUILTIN_EDITOR_PREFERENCES: EditorPreferences = {
  family: "mono",
  size: 15,
  height: 1.75,
  spacing: "regular",
  numbers: false,
  wrap: true,
  hanging: true,
  bar: true,
  spell: false,
  vim: false,
  delay: 1,
};

export const DEFAULT_PROJECT_FILE = "planner/sitemap.json";

export const BUILTIN_APP_CONFIG: AppConfig = {
  allowEdit: true,
  localMode: "edit",
  publishedMode: "read",
  icons: { enabled: true, family: "rounded" },
  editor: BUILTIN_EDITOR_PREFERENCES,
  projects: [{ file: DEFAULT_PROJECT_FILE }],
};

export const EDITOR_FONT_STACKS: Record<EditorFontFamily, string> = {
  mono: "ui-monospace, Menlo, Consolas, monospace",
  sans: "system-ui, sans-serif",
  serif: 'Georgia, "Hiragino Mincho ProN", serif',
};

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** Accepts only valid preference values; anything else falls back. */
export function normalizeEditorPreferences(input: unknown, fallback: EditorPreferences = BUILTIN_EDITOR_PREFERENCES): EditorPreferences {
  const out: EditorPreferences = { ...fallback };
  if (!isRecord(input)) return out;
  const v = input;
  if (typeof v.family === "string" && Object.hasOwn(EDITOR_FONT_STACKS, v.family)) out.family = v.family as EditorFontFamily;
  if (Number.isInteger(v.size) && (v.size as number) >= 10 && (v.size as number) <= 24) out.size = v.size as number;
  if (typeof v.height === "number" && v.height >= 1.2 && v.height <= 2.4) out.height = v.height;
  if (v.spacing === "compact" || v.spacing === "regular" || v.spacing === "spacious") out.spacing = v.spacing;
  if ((AUTOSAVE_DELAYS as readonly unknown[]).includes(v.delay)) out.delay = v.delay as AutosaveDelay;
  for (const key of ["numbers", "wrap", "hanging", "bar", "spell", "vim"] as const)
    if (typeof v[key] === "boolean") out[key] = v[key] as boolean;
  return out;
}

export class AppConfigError extends Error {
  override name = "AppConfigError";
}

const SAFE_PROJECT_FILE = /^(?!\/)(?!.*(?:^|\/)\.\.?(?:\/|$))[A-Za-z0-9._\/-]+\.json$/;

/** True for a relative, normalized .json path without traversal. */
export function isSafeProjectFile(file: unknown): file is string {
  return typeof file === "string" && SAFE_PROJECT_FILE.test(file) && !file.includes("//") && !file.includes("\\");
}

/** Validates planner.config.json. Unknown keys are ignored; invalid values are errors. */
export function normalizeAppConfig(input: unknown): AppConfig {
  if (input === undefined) return structuredClone(BUILTIN_APP_CONFIG);
  if (!isRecord(input)) throw new AppConfigError("planner.config.json はオブジェクトにしてください。");
  const config = structuredClone(BUILTIN_APP_CONFIG);
  if ("allowEdit" in input) {
    if (typeof input.allowEdit !== "boolean") throw new AppConfigError("allowEdit は真偽値で指定してください。");
    config.allowEdit = input.allowEdit;
  }
  for (const key of ["localMode", "publishedMode"] as const) {
    if (!(key in input)) continue;
    if (input[key] !== "read" && input[key] !== "edit") throw new AppConfigError(key + " は read か edit で指定してください。");
    config[key] = input[key] as ViewMode;
  }
  if ("icons" in input) {
    const icons = input.icons;
    if (!isRecord(icons)) throw new AppConfigError("icons はオブジェクトにしてください。");
    if ("enabled" in icons) {
      if (typeof icons.enabled !== "boolean") throw new AppConfigError("icons.enabled は真偽値で指定してください。");
      config.icons.enabled = icons.enabled;
    }
    if ("family" in icons) {
      if (typeof icons.family !== "string" || !/^[a-z0-9-]+$/.test(icons.family))
        throw new AppConfigError("icons.family を確認してください。");
      config.icons.family = icons.family;
    }
  }
  if ("editor" in input) config.editor = normalizeEditorPreferences(input.editor);
  if ("projects" in input) {
    const list = input.projects;
    if (!Array.isArray(list) || !list.length) throw new AppConfigError("projects は1件以上の配列にしてください。");
    const files = new Set<string>();
    config.projects = list.map((entry) => {
      const file = isRecord(entry) ? entry.file : undefined;
      if (!isSafeProjectFile(file)) throw new AppConfigError("projects[].file にはプロジェクト内の .json の相対パスを指定してください。");
      if (files.has(file)) throw new AppConfigError("projects[].file が重複しています → " + file);
      files.add(file);
      return { file };
    });
  }
  return config;
}

/** The view mode a fresh page opens in. allowEdit=false always forces read mode. */
export function initialViewMode(config: AppConfig, environment: "local" | "published"): ViewMode {
  if (!config.allowEdit) return "read";
  return environment === "local" ? config.localMode : config.publishedMode;
}
