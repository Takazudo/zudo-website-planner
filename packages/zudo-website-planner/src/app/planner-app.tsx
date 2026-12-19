"use client";
import { getScope, Show, signal, computed } from "@takazudo/zfb/zudo-react";
import { normalizeAppConfig } from "../config/index.js";
import { parseProject } from "../model/index.js";
import { readBootData, type BootData, type BootProject } from "./boot.js";
import { createPersistence } from "./data/persistence.js";
import { AppShell } from "./shell/app-shell.js";
import { createPlannerStore, type PlannerStore } from "./state/store.js";

export const LOCAL_API_BASE = "/__zwp/api";

interface LocalSession {
  session: string | null;
  projects: BootProject[];
  revisions: Record<string, string>;
}

async function loadLocal(signalAbort: AbortSignal): Promise<LocalSession> {
  const response = await fetch(LOCAL_API_BASE + "/session", {
    headers: { accept: "application/json" },
    cache: "no-store",
    signal: signalAbort,
  });
  const body = (await response.json()) as LocalSession & { message?: string };
  if (!response.ok) throw new Error(body.message || "ローカルデータを読み込めませんでした。");
  return { ...body, projects: body.projects.map((p) => ({ file: p.file, project: parseProject(JSON.stringify(p.project)) })) };
}

async function createStore(boot: BootData, abort: AbortSignal): Promise<PlannerStore> {
  const config = normalizeAppConfig(boot.config);
  const base = { environment: boot.environment, config, icons: boot.icons, uiIcons: boot.uiIcons };
  if (boot.environment === "local") {
    const local = await loadLocal(abort);
    // The server issues no session when editing is disallowed, even if the page's boot config is stale.
    const localConfig = local.session ? config : { ...config, allowEdit: false };
    return createPlannerStore({
      ...base,
      config: localConfig,
      projects: local.projects,
      revisions: local.revisions,
      session: local.session,
    });
  }
  return createPlannerStore({
    ...base,
    projects: boot.projects.map((p) => ({ file: p.file, project: parseProject(JSON.stringify(p.project)) })),
  });
}

/** The planner application island. Boot data comes from the #zwp-boot element the page renders. */
export function PlannerApp() {
  const scope = getScope();
  const store = signal<PlannerStore | null>(null);
  const failure = signal("");
  const ready = computed(() => store.value !== null);
  const failed = computed(() => failure.value !== "");
  scope.onActivate(() => {
    createStore(readBootData(), scope.abortSignal)
      .then((created) => {
        if (scope.abortSignal.aborted) return;
        created.setPersistence(createPersistence(created));
        store.value = created;
      })
      .catch((error: Error) => {
        if (!scope.abortSignal.aborted) failure.value = error.message || "読み込みに失敗しました。";
      });
  });
  return (
    <Show
      when={ready}
      fallback={() => (
        <Show
          when={failed}
          fallback={() => (
            <div class="zwp-loading" role="status">
              読み込み中…
            </div>
          )}
        >
          {() => (
            <div class="zwp-loading" role="alert">
              {failure}
            </div>
          )}
        </Show>
      )}
    >
      {() => <AppShell store={store.value!} />}
    </Show>
  );
}
