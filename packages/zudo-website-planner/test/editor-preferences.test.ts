import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILTIN_APP_CONFIG, BUILTIN_EDITOR_PREFERENCES, normalizeAppConfig, type EditorPreferences } from "../src/config/index.js";
import {
  appEditorDefaults,
  editorPreferences,
  PREFERENCES_KEY,
  preferenceDiff,
  resolvePreferences,
  storageWritable,
} from "../src/app/editor/preferences.js";
import { statusText } from "../src/app/editor/zudo-editor.js";
import { STORAGE_PREFIX } from "../src/app/state/storage.js";
import type { PlannerStore } from "../src/app/state/store.js";

const FULL_KEY = STORAGE_PREFIX + PREFERENCES_KEY;

class MemoryStorage {
  map = new Map<string, string>();
  getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.map.set(key, String(value));
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
}

let storage: MemoryStorage;
let listeners: ((event: { key: string | null }) => void)[];

beforeEach(() => {
  storage = new MemoryStorage();
  listeners = [];
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("addEventListener", (type: string, listener: (event: { key: string | null }) => void) => {
    if (type === "storage") listeners.push(listener);
  });
});
afterEach(() => vi.unstubAllGlobals());

const storeWith = (editor?: Partial<EditorPreferences>) =>
  ({ config: normalizeAppConfig({ editor: { ...BUILTIN_EDITOR_PREFERENCES, ...editor } }) }) as unknown as PlannerStore;

describe("preference precedence", () => {
  it("uses built-in defaults when the app config has no editor section", () => {
    expect(appEditorDefaults(structuredClone(BUILTIN_APP_CONFIG))).toEqual(BUILTIN_EDITOR_PREFERENCES);
  });

  it("app config overrides built-ins and personal overrides win over both", () => {
    const defaults = appEditorDefaults(normalizeAppConfig({ editor: { size: 17, numbers: true } }));
    expect(defaults.size).toBe(17);
    expect(defaults.numbers).toBe(true);
    const prefs = resolvePreferences({ size: 20 }, defaults);
    expect(prefs.size).toBe(20);
    expect(prefs.numbers).toBe(true);
    expect(prefs.family).toBe("mono");
  });

  it("ignores invalid, unknown and permission keys individually", () => {
    const defaults = BUILTIN_EDITOR_PREFERENCES;
    const prefs = resolvePreferences(
      { size: 99, height: "2", family: "comic", spacing: "huge", delay: 7, wrap: "no", vim: true, allowEdit: false, localMode: "read" },
      defaults,
    );
    expect(prefs).toEqual({ ...defaults, vim: true });
    expect(prefs).not.toHaveProperty("allowEdit");
    expect(resolvePreferences("garbage", defaults)).toEqual(defaults);
    expect(resolvePreferences(null, defaults)).toEqual(defaults);
    expect(resolvePreferences([1, 2], defaults)).toEqual(defaults);
  });

  it("accepts the ranges of the dialog controls", () => {
    const d = BUILTIN_EDITOR_PREFERENCES;
    expect(resolvePreferences({ size: 10, height: 1.2 }, d)).toMatchObject({ size: 10, height: 1.2 });
    expect(resolvePreferences({ size: 24, height: 2.4 }, d)).toMatchObject({ size: 24, height: 2.4 });
    expect(resolvePreferences({ size: 9.5, height: 2.45 }, d)).toMatchObject({ size: 15, height: 1.75 });
    for (const delay of [1, 3, 10, 30]) expect(resolvePreferences({ delay }, d).delay).toBe(delay);
  });

  it("stores only keys that differ from the app defaults", () => {
    const defaults = { ...BUILTIN_EDITOR_PREFERENCES, size: 17 };
    expect(preferenceDiff({ ...defaults }, defaults)).toEqual({});
    expect(preferenceDiff({ ...defaults, size: 15, vim: true }, defaults)).toEqual({ size: 15, vim: true });
  });
});

describe("editorPreferences state", () => {
  it("loads overrides from storage and saves the diff", () => {
    storage.setItem(FULL_KEY, JSON.stringify({ size: 18, numbers: true }));
    const state = editorPreferences(storeWith());
    expect(state.current.value).toMatchObject({ size: 18, numbers: true });
    expect(state.save({ ...state.defaults, spacing: "compact" })).toBe(true);
    expect(JSON.parse(storage.getItem(FULL_KEY)!)).toEqual({ spacing: "compact" });
    expect(state.current.value.size).toBe(15);
  });

  it("removes the key when preferences equal the app defaults", () => {
    storage.setItem(FULL_KEY, JSON.stringify({ size: 18 }));
    const state = editorPreferences(storeWith({ size: 12 }));
    expect(state.save({ ...state.defaults })).toBe(true);
    expect(storage.getItem(FULL_KEY)).toBeNull();
    expect(state.current.value.size).toBe(12);
  });

  it("ignores corrupted storage", () => {
    storage.setItem(FULL_KEY, "{not json");
    expect(editorPreferences(storeWith()).current.value).toEqual(BUILTIN_EDITOR_PREFERENCES);
  });

  it("applies preferences to the tab when storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem() {
        throw new DOMException("blocked", "SecurityError");
      },
      removeItem() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
    expect(storageWritable()).toBe(false);
    const state = editorPreferences(storeWith());
    expect(state.current.value).toEqual(BUILTIN_EDITOR_PREFERENCES);
    expect(state.save({ ...state.defaults, size: 20 })).toBe(false);
    expect(state.current.value.size).toBe(20);
  });

  it("follows storage events from other tabs", () => {
    const state = editorPreferences(storeWith());
    storage.setItem(FULL_KEY, JSON.stringify({ vim: true }));
    for (const listener of listeners) listener({ key: "unrelated" });
    expect(state.current.value.vim).toBe(false);
    for (const listener of listeners) listener({ key: FULL_KEY });
    expect(state.current.value.vim).toBe(true);
    storage.removeItem(FULL_KEY);
    for (const listener of listeners) listener({ key: null });
    expect(state.current.value.vim).toBe(false);
  });
});

describe("statusText", () => {
  it("reports one-based line and column and the Vim mode", () => {
    expect(statusText("ab\ncd", 0, null)).toBe("Ln 1   Col 1   ·   Markdown");
    expect(statusText("ab\ncd", 4, null)).toBe("Ln 2   Col 2   ·   Markdown");
    expect(statusText("ab", 2, "insert")).toBe("INSERT  ·  Ln 1   Col 3   ·   Markdown");
  });
});
