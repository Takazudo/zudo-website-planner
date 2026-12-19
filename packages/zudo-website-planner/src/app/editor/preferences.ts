import { signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { normalizeEditorPreferences, type AppConfig, type EditorPreferences } from "../../config/index.js";
import { readStored, STORAGE_PREFIX, writeStored } from "../state/storage.js";
import type { PlannerStore } from "../state/store.js";

/**
 * Personal Markdown editor preferences.
 *
 * Precedence: built-in defaults < app config (planner.config.json `editor`) <
 * valid personal overrides in this browser. Only keys that differ from the
 * current app defaults are stored, so a later change to the app defaults
 * reaches every preference the person never changed. Overrides live in
 * localStorage only; they never enter project data or exports.
 */
export const PREFERENCES_KEY = "editor:v1";

const PREFERENCE_KEYS = ["family", "size", "height", "spacing", "numbers", "wrap", "hanging", "bar", "spell", "vim", "delay"] as const;

/** The app's defaults: built-ins overlaid with planner.config.json. */
export function appEditorDefaults(config: AppConfig): EditorPreferences {
  return normalizeEditorPreferences(config.editor);
}

/** Applies stored overrides to the app defaults, ignoring invalid or unknown values. */
export function resolvePreferences(stored: unknown, defaults: EditorPreferences): EditorPreferences {
  return normalizeEditorPreferences(stored, defaults);
}

/** The keys of `prefs` that differ from `defaults`. */
export function preferenceDiff(prefs: EditorPreferences, defaults: EditorPreferences): Partial<EditorPreferences> {
  const diff: Record<string, unknown> = {};
  for (const key of PREFERENCE_KEYS) if (prefs[key] !== defaults[key]) diff[key] = prefs[key];
  return diff as Partial<EditorPreferences>;
}

export function samePreferences(a: EditorPreferences, b: EditorPreferences): boolean {
  return PREFERENCE_KEYS.every((key) => a[key] === b[key]);
}

/** True when localStorage can be written. Private modes and blocked storage can throw on access. */
export function storageWritable(): boolean {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return false;
    const probe = STORAGE_PREFIX + "probe";
    storage.setItem(probe, "1");
    storage.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

export interface PreferenceState {
  /** Current app defaults (built-ins + app config). */
  readonly defaults: EditorPreferences;
  /** Effective preferences for this tab. */
  readonly current: ReadonlySignal<EditorPreferences>;
  /** Applies preferences to this tab and stores the diff. Returns false when storage refused the write. */
  save(prefs: EditorPreferences): boolean;
}

const states = new WeakMap<PlannerStore, PreferenceState>();

/** Per-store preference state. Follows `storage` events from other tabs. */
export function editorPreferences(store: PlannerStore): PreferenceState {
  const existing = states.get(store);
  if (existing) return existing;
  const defaults = appEditorDefaults(store.config);
  const current = signal(resolvePreferences(readStored(PREFERENCES_KEY), defaults));
  const state: PreferenceState = {
    defaults,
    current,
    save(prefs) {
      const next = resolvePreferences(prefs, defaults);
      current.value = next;
      const diff = preferenceDiff(next, defaults);
      return writeStored(PREFERENCES_KEY, Object.keys(diff).length ? diff : undefined);
    },
  };
  globalThis.addEventListener?.("storage", (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_PREFIX + PREFERENCES_KEY) return;
    const next = resolvePreferences(readStored(PREFERENCES_KEY), defaults);
    if (!samePreferences(next, current.value)) current.value = next;
  });
  states.set(store, state);
  return state;
}
