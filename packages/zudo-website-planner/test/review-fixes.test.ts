import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computed } from "@takazudo/zfb/zudo-react";
import { rebaseProject } from "../src/app/data/persistence.js";
import { createPlannerStore, draftKey, type PersistenceAdapter } from "../src/app/state/store.js";
import { normalizeAppConfig } from "../src/config/index.js";
import { findNode, validateProject, type PlannerProject } from "../src/model/index.js";

const fixture = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as PlannerProject;

function makeStore(allowEdit = true) {
  const writes: unknown[] = [];
  const persistence: PersistenceAdapter = {
    enqueue: (file, change) => writes.push({ file, change }),
    flush: async () => {},
    busy: computed(() => false),
  };
  const store = createPlannerStore({
    environment: "local",
    config: normalizeAppConfig({ localMode: "edit", allowEdit }),
    icons: { family: "rounded", icons: {} },
    uiIcons: {},
    projects: [{ file: "planner/sitemap.json", project: fixture("zzmod.json") }],
  });
  store.setPersistence(persistence);
  return { store, writes };
}

describe("note flush when leaving edit mode", () => {
  it("lets a closing editor save in read mode but never when editing is disallowed", () => {
    const { store, writes } = makeStore();
    store.viewMode.value = "read";
    expect(store.commitPage({ id: "products", body: "a" })).toMatchObject({ ok: false });
    expect(store.commitPage({ id: "products", body: "a" }, { immediate: true, flush: true })).toEqual({ ok: true });
    expect(writes).toHaveLength(1);
    const locked = makeStore(false);
    expect(locked.store.commitPage({ id: "products", body: "a" }, { flush: true })).toMatchObject({ ok: false });
    expect(locked.writes).toHaveLength(0);
  });
});

describe("rebaseProject", () => {
  it("drops drafts of the replaced project and bumps the rebase counter", () => {
    const { store } = makeStore();
    store.setDraft("products", "draft text");
    const before = store.rebases.value;
    rebaseProject(store, "planner/sitemap.json", fixture("zzmod.json"));
    expect(store.drafts.value.has(draftKey("planner/sitemap.json", "products"))).toBe(false);
    expect(store.rebases.value).toBe(before + 1);
  });
});

describe("property keys", () => {
  it("rejects keys with line breaks like the JSON Schema pattern", () => {
    const project = fixture("zzmod.json");
    findNode(project.root, "products")!.props = [{ key: "a\nb", value: "x" }];
    expect(() => validateProject(project)).toThrow();
  });
});
