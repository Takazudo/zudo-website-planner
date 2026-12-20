import { computed, getScope, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { DataControls } from "../data/data-controls.js";
import { DetailsHost } from "../details/details-host.js";
import { SettingsButton } from "../editor/settings-dialog.js";
import { MapStage } from "../map/map-stage.js";
import { persistTheme, type PlannerStore } from "../state/store.js";
import { TreePanel } from "../tree/tree-panel.js";
import { Glyph } from "../ui/glyph.js";

const pressed = (value: ReadonlySignal<boolean>) => computed(() => (value.value ? "true" : "false"));

/** The zudo-website-planner symbol, shared with the documentation site (apps/docs/public/img/logo.svg). */
function BrandMark() {
  return (
    <svg class="zwp-brand__mark" viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
      <path d="M30 4H70V34H55V44H84V62H98V96H87V73H71V96H60V62H74V54H26V62H40V96H29V73H13V96H2V62H16V44H45V34H30Z" />
    </svg>
  );
}

function ProjectSwitcher(props: { store: PlannerStore }) {
  const { store } = props;
  const name = computed(() => store.project.value.name);
  if (store.projects.value.length < 2) {
    return (
      <div class="zwp-project zwp-project--single">
        <span class="zwp-ellipsis">{name}</span>
      </div>
    );
  }
  const selectRef: { current: HTMLSelectElement | null } = { current: null };
  // A select cannot hold reactive regions, so renamed projects update the option text directly.
  getScope().effect(() => {
    const names = new Map(store.projects.value.map((record) => [record.file, record.current.name]));
    for (const option of selectRef.current?.options ?? []) option.textContent = names.get(option.value) ?? option.textContent;
  });
  const onChange = (event: Event & { currentTarget: HTMLSelectElement }) => {
    const select = event.currentTarget;
    const next = select.value;
    if (store.drafts.value.size > 0 && !globalThis.confirm("確定していないノートの下書きがあります。プロジェクトを切り替えますか？")) {
      select.value = store.activeFile.value;
      return;
    }
    store.switchProject(next);
  };
  return (
    <label class="zwp-project">
      <span class="zwp-visually-hidden">プロジェクト</span>
      <select ref={selectRef} class="zwp-project__select" on:change={onChange}>
        {store.projects.value.map((record) => (
          <option value={record.file} selected={record.file === store.activeFile.value}>
            {record.current.name}
          </option>
        ))}
      </select>
      <Glyph store={store} name="chevron-down" class="zwp-project__caret" />
    </label>
  );
}

function ModeSwitch(props: { store: PlannerStore }) {
  const { store } = props;
  if (!store.config.allowEdit) {
    // R07 keeps the group with only the pressed 閲覧 segment when editing is not allowed.
    return (
      <div class="zwp-segmented zwp-mode-locked" role="group" aria-label="操作モード">
        <span class="zwp-segmented__current" title="閲覧モード">
          <Glyph store={store} name="eye" />
          閲覧
        </span>
      </div>
    );
  }
  const isRead = computed(() => store.viewMode.value === "read");
  const isEdit = computed(() => store.viewMode.value === "edit");
  return (
    <div class="zwp-segmented zwp-mode" role="group" aria-label="操作モード">
      <button
        type="button"
        title="閲覧モード"
        aria-pressed={pressed(isRead)}
        on:click={() => {
          store.viewMode.value = "read";
        }}
      >
        <Glyph store={store} name="eye" />
        閲覧
      </button>
      <button
        type="button"
        title="編集モード"
        aria-pressed={pressed(isEdit)}
        on:click={() => {
          store.viewMode.value = "edit";
        }}
      >
        <Glyph store={store} name="pen" />
        編集
      </button>
    </div>
  );
}

function ThemeToggle(props: { store: PlannerStore }) {
  const { store } = props;
  const label = computed(() => (store.theme.value === "dark" ? "ライトモード" : "ダークモード"));
  const isDark = computed(() => store.theme.value === "dark");
  const isLight = computed(() => store.theme.value !== "dark");
  return (
    <button
      type="button"
      class="zwp-icon-button"
      aria-label={label}
      title={label}
      on:click={() => {
        store.theme.value = store.theme.value === "dark" ? "light" : "dark";
        persistTheme(store.theme.value);
      }}
    >
      <span class="zwp-theme-icon" hidden={isDark}>
        <Glyph store={store} name="moon" />
      </span>
      <span class="zwp-theme-icon" hidden={isLight}>
        <Glyph store={store} name="sun" />
      </span>
    </button>
  );
}

export function AppShell(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  scope.effect(() => {
    document.documentElement.dataset.theme = store.theme.value;
  });
  scope.effect(() => {
    document.title = store.project.value.name + " · zudo-website-planner";
  });
  scope.effect(() => {
    document.documentElement.dataset.zwpMode = store.viewMode.value;
  });
  scope.onActivate(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (store.hasUnsavedWork()) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  });

  const narrow = signal(false);
  scope.onActivate(() => {
    const query = window.matchMedia("(max-width: 960px)");
    const update = () => {
      narrow.value = query.matches;
      // The tree drawer starts closed on narrow screens so the map stays visible.
      if (query.matches) store.leftOpen.value = false;
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  });
  let lastSelected = store.selectedId.value;
  scope.effect(() => {
    const id = store.selectedId.value;
    if (id !== lastSelected && narrow.value) store.leftOpen.value = false;
    lastSelected = id;
  });
  const shadeHidden = computed(() => !(narrow.value && store.leftOpen.value));
  const leftHidden = computed(() => !store.leftOpen.value);
  const leftPressed = pressed(store.leftOpen);
  const rightPressed = pressed(store.rightOpen);
  const mainClass = computed(
    () =>
      "zwp-main" +
      (store.leftOpen.value ? " zwp-main--left" : "") +
      (store.rightOpen.value ? " zwp-main--details" : "") +
      " zwp-main--dock-" +
      store.dock.value,
  );

  return (
    <div class="zwp-root">
      <header class="zwp-header">
        <div class="zwp-brand">
          <BrandMark />
          <span>zudo-website-planner</span>
        </div>
        <i class="zwp-sep zwp-sep--brand" />
        <ProjectSwitcher store={store} />
        <div class="zwp-spacer" />
        <DataControls
          store={store}
          between={
            <>
              <ModeSwitch store={store} />
              <SettingsButton store={store} />
            </>
          }
        />
        <ThemeToggle store={store} />
        <i class="zwp-sep" />
        <button
          type="button"
          class="zwp-icon-button zwp-panel-toggle"
          aria-label="サイトツリーの表示切替"
          title="サイトツリーの表示切替"
          aria-controls="zwp-left"
          aria-pressed={leftPressed}
          on:click={() => {
            store.leftOpen.value = !store.leftOpen.value;
          }}
        >
          <Glyph store={store} name="panel-left" />
        </button>
        <button
          type="button"
          class="zwp-icon-button zwp-panel-toggle"
          aria-label="ページ詳細の表示切替"
          title="ページ詳細の表示切替"
          aria-controls="zwp-details"
          aria-pressed={rightPressed}
          on:click={() => {
            store.rightOpen.value = !store.rightOpen.value;
          }}
        >
          <Glyph store={store} name="panel-right" />
        </button>
      </header>
      <main class={mainClass}>
        <div
          class="zwp-shade"
          hidden={shadeHidden}
          on:click={() => {
            store.leftOpen.value = false;
          }}
        />
        <aside id="zwp-left" class="zwp-left" aria-label="サイトツリー" hidden={leftHidden}>
          <TreePanel store={store} />
        </aside>
        <div class="zwp-stage">
          <MapStage store={store} />
        </div>
        <DetailsHost store={store} />
      </main>
    </div>
  );
}
