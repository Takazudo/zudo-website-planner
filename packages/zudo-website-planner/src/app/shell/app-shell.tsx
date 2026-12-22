import { computed, getScope, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { DataControls } from "../data/data-controls.js";
import { DetailsHost } from "../details/details-host.js";
import { SettingsButton } from "../editor/settings-dialog.js";
import { ProjectNoteButton, ProjectNoteDialog } from "../editor/project-note.js";
import { MapStage } from "../map/map-stage.js";
import { deviceTheme, type PlannerStore } from "../state/store.js";
import { ThemeMenu } from "./theme-menu.js";
import { TreePanel } from "../tree/tree-panel.js";
import { LegendDialog } from "../marks/legend-dialog.js";
import { bindMarkKeys } from "../marks/mark-keys.js";
import { marksState } from "../marks/marks-state.js";
import { MarkToast } from "../marks/mark-toast.js";
import { Glyph } from "../ui/glyph.js";
import { AboutButton } from "./about-dialog.js";
import { BrandMark } from "./brand-mark.js";
import { requestProjectSwitch } from "./switch-project.js";
import { CommandPalette, PaletteButton } from "../commands/command-palette.js";
import { commandState } from "../commands/command-state.js";
import { plannerCommands } from "../commands/planner-commands.js";
import { Tooltip } from "../ui/tooltip.js";

const pressed = (value: ReadonlySignal<boolean>) => computed(() => (value.value ? "true" : "false"));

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
  getScope().effect(() => {
    const file = store.activeFile.value;
    if (selectRef.current) selectRef.current.value = file;
  });
  const onChange = (event: Event & { currentTarget: HTMLSelectElement }) => {
    const select = event.currentTarget;
    if (!requestProjectSwitch(store, select.value)) select.value = store.activeFile.value;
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
        <span class="zwp-segmented__current" data-zwp-tip="このプランナーは閲覧専用です">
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
        data-zwp-tip="閲覧モードに切り替え"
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
        data-zwp-tip="編集モードに切り替え"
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

export function AppShell(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  scope.effect(() => {
    document.documentElement.dataset.theme = store.theme.value;
  });
  scope.onActivate(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => {
      store.systemTheme.value = deviceTheme();
    };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  });
  scope.effect(() => {
    document.title = store.project.value.name + " · zudo-website-planner";
  });
  scope.effect(() => {
    document.documentElement.dataset.zwpMode = store.viewMode.value;
  });
  scope.onActivate(() => bindMarkKeys(store));
  scope.onActivate(() => commandState(store).register(() => plannerCommands(store)));
  // Reading keeps only the primary selection, and coming back to editing starts from it.
  let editing = store.canEdit.value;
  scope.effect(() => {
    const before = editing;
    editing = store.canEdit.value;
    if (editing || !before) return;
    const marks = marksState(store);
    marks.boxTool.value = false;
    marks.clearSelection();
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
    if (id !== lastSelected && narrow.value && store.selection.value.size < 2) store.leftOpen.value = false;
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
        <ProjectNoteButton store={store} class="zwp-header__note" />
        <div class="zwp-spacer" />
        <DataControls
          store={store}
          between={
            <>
              <PaletteButton store={store} />
              <ModeSwitch store={store} />
              <SettingsButton store={store} />
            </>
          }
        />
        <ThemeMenu store={store} />
        <AboutButton store={store} />
        <i class="zwp-sep" />
        <button
          type="button"
          class="zwp-icon-button zwp-panel-toggle"
          aria-label="サイトツリーの表示切替"
          data-zwp-tip={computed(() => (store.leftOpen.value ? "サイトツリーを閉じる" : "サイトツリーを開く"))}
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
          data-zwp-tip={computed(() => (store.rightOpen.value ? "ページ詳細を閉じる" : "ページ詳細を開く"))}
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
        <MarkToast store={store} />
      </main>
      <LegendDialog store={store} />
      <ProjectNoteDialog store={store} />
      <CommandPalette store={store} />
      <Tooltip />
    </div>
  );
}
