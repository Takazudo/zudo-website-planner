import { computed, getScope, Show, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { CollectionStackGlyph } from "../collections/collection-glyph.js";
import { ExtraGlyph } from "./map-glyphs.js";
import { MarkDots } from "../marks/mark-parts.js";
import { marksState } from "../marks/marks-state.js";
import { NODE_WIDTH_MAX, NODE_WIDTH_MIN, NODE_WIDTH_STEP, type MapState, type NodeWidthMode } from "./map-state.js";
import { SHORTCUTS } from "../ui/shortcuts.js";

const pressed = (value: ReadonlySignal<boolean>) => computed(() => (value.value ? "true" : "false"));

function DisplaySettings(props: {
  map: MapState;
  anyClosed: ReadonlySignal<boolean>;
  noCollections: ReadonlySignal<boolean>;
  onFoldAll(open: boolean): void;
  onSpreadAll(open: boolean): void;
  onClose(): void;
}) {
  const { map } = props;
  const scope = getScope();
  const rangeRef: { current: HTMLInputElement | null } = { current: null };
  const pathsRef: { current: HTMLInputElement | null } = { current: null };
  const markNamesRef: { current: HTMLInputElement | null } = { current: null };
  const mode = (value: NodeWidthMode) => pressed(computed(() => map.view.value.mode === value));
  const auto = computed(() => map.view.value.mode === "auto");
  const widthLabel = computed(() => (map.view.value.mode === "max" ? "最大幅" : "幅"));
  const widthText = computed(() => map.view.value.width + " px");
  const shortPressed = pressed(computed(() => !map.view.value.full));
  const fullPressed = pressed(computed(() => map.view.value.full));
  scope.effect(() => {
    const view = map.view.value;
    if (rangeRef.current) rangeRef.current.value = String(view.width);
    if (pathsRef.current) pathsRef.current.checked = view.paths;
    if (markNamesRef.current) markNamesRef.current.checked = view.markNames;
  });
  return (
    <div class="zwp-map-settings" id="zwp-map-settings" role="dialog" aria-label="表示設定">
      <div class="zwp-map-settings__row">
        <strong>ノード幅</strong>
        <button type="button" class="zwp-map-settings__reset" on:click={() => map.resetView()}>
          初期設定に戻す
        </button>
      </div>
      <div class="zwp-map-settings__segments" role="group" aria-label="ノード幅">
        <button type="button" aria-pressed={mode("fixed")} on:click={() => map.setView({ mode: "fixed" })}>
          固定
        </button>
        <button type="button" aria-pressed={mode("max")} on:click={() => map.setView({ mode: "max" })}>
          上限あり
        </button>
        <button type="button" aria-pressed={mode("auto")} on:click={() => map.setView({ mode: "auto" })}>
          自動
        </button>
      </div>
      <div hidden={auto}>
        <label class="zwp-map-settings__row" for="zwp-map-width">
          <span>{widthLabel}</span>
          <output for="zwp-map-width">{widthText}</output>
        </label>
        <input
          ref={rangeRef}
          id="zwp-map-width"
          class="zwp-map-settings__range"
          type="range"
          min={String(NODE_WIDTH_MIN)}
          max={String(NODE_WIDTH_MAX)}
          step={String(NODE_WIDTH_STEP)}
          value={String(map.view.value.width)}
          on:input={(event) => map.setView({ width: Number(event.currentTarget.value) })}
        />
      </div>
      <strong>ページ名</strong>
      <div class="zwp-map-settings__segments" role="group" aria-label="ページ名">
        <button type="button" aria-pressed={shortPressed} on:click={() => map.setView({ full: false })}>
          短い名前
        </button>
        <button type="button" aria-pressed={fullPressed} on:click={() => map.setView({ full: true })}>
          正式タイトル
        </button>
      </div>
      <label class="zwp-map-settings__row zwp-map-settings__check">
        URLパスを表示
        <input
          ref={pathsRef}
          type="checkbox"
          checked={map.view.value.paths}
          on:change={(event) => map.setView({ paths: event.currentTarget.checked })}
        />
      </label>
      <label class="zwp-map-settings__row zwp-map-settings__check">
        マーク名を表示
        <input
          ref={markNamesRef}
          type="checkbox"
          checked={map.view.value.markNames}
          on:change={(event) => map.setView({ markNames: event.currentTarget.checked })}
        />
      </label>
      <hr />
      <div class="zwp-map-settings__row">
        <button
          type="button"
          on:click={() => {
            props.onFoldAll(false);
            props.onClose();
          }}
        >
          すべて折りたたむ
        </button>
        <button
          type="button"
          on:click={() => {
            props.onFoldAll(true);
            props.onClose();
          }}
        >
          すべて展開
        </button>
      </div>
      <div class="zwp-map-settings__spread" hidden={props.noCollections}>
        <strong>
          <CollectionStackGlyph />
          コレクションのページ
        </strong>
        <div class="zwp-map-settings__row">
          <button
            type="button"
            on:click={() => {
              props.onSpreadAll(false);
              props.onClose();
            }}
          >
            すべてまとめる
          </button>
          <button
            type="button"
            on:click={() => {
              props.onSpreadAll(true);
              props.onClose();
            }}
          >
            すべて展開
          </button>
        </div>
      </div>
    </div>
  );
}

/** 凡例: opens the legend. While marks are highlighted it says so and offers to clear them. */
function LegendButton(props: { store: PlannerStore }) {
  const { store } = props;
  const state = marksState(store);
  const on = computed(() => state.highlight.value.size > 0);
  const off = computed(() => !on.value);
  const empty = computed(() => state.legend.value.length === 0);
  const noDots = computed(() => shown.value.length === 0);
  const shown = computed(() =>
    state.legend.value.filter(({ id }) => (on.value ? state.highlight.value.has(id) : !state.hiddenOnMap.value.has(id))),
  );
  const wrapRef: { current: HTMLButtonElement | null } = { current: null };
  return (
    <>
      <button
        type="button"
        ref={wrapRef}
        class={computed(
          () => "zwp-map__legend" + (on.value ? " zwp-map__legend--on" : "") + (empty.value ? " zwp-map__legend--empty" : ""),
        )}
        aria-haspopup="dialog"
        aria-label={computed(() => (on.value ? "凡例（強調中: " + shown.value.map((mark) => mark.label).join("、") + "）" : "凡例"))}
        data-zwp-tip={computed(() => (on.value ? "強調中のマーク。凡例を開く" : "マークの色と意味を見る"))}
        on:click={() => state.openLegend()}
      >
        <MarkDots marks={shown} />
        <span class="zwp-map__legend-icon" hidden={computed(() => !noDots.value)}>
          <Glyph store={store} name="list" />
        </span>
        <span class="zwp-map__legend-text">{computed(() => (on.value ? "強調中" : "凡例"))}</span>
      </button>
      <button
        type="button"
        class="zwp-icon-button zwp-map__unhighlight"
        aria-label="強調を解除"
        data-zwp-tip="強調を解除"
        data-zwp-tip-keys={SHORTCUTS.clear}
        hidden={off}
        on:click={() => {
          state.clearHighlight();
          wrapRef.current?.focus({ preventScroll: true });
        }}
      >
        <Glyph store={store} name="close" />
      </button>
    </>
  );
}

export function MapToolbar(props: {
  store: PlannerStore;
  map: MapState;
  anyClosed: ReadonlySignal<boolean>;
  noBranches: ReadonlySignal<boolean>;
  onFoldAll(open: boolean): void;
  /** At least one collection is still a stack; the button then spreads them all. */
  anyGathered: ReadonlySignal<boolean>;
  noCollections: ReadonlySignal<boolean>;
  onSpreadAll(open: boolean): void;
  onToggleBox(event: MouseEvent): void;
}) {
  const { store, map } = props;
  const scope = getScope();
  const open = signal(false);
  const wrapRef: { current: HTMLDivElement | null } = { current: null };
  const prefsRef: { current: HTMLButtonElement | null } = { current: null };
  const horizontal = pressed(computed(() => map.orientation.value === "horizontal"));
  const vertical = pressed(computed(() => map.orientation.value === "vertical"));
  const expanded = pressed(open);
  const readOnly = computed(() => !store.canEdit.value);
  const boxOn = pressed(marksState(store).boxTool);
  const expandTitle = computed(() => (props.anyClosed.value ? "マップをすべて展開" : "マップを折りたたむ"));
  const showExpand = computed(() => props.anyClosed.value);
  const showCollapse = computed(() => !props.anyClosed.value);
  const spreadTitle = computed(() => (props.anyGathered.value ? "コレクションのページをすべて展開" : "コレクションをすべてまとめる"));
  const showGather = computed(() => !props.anyGathered.value);
  const close = () => {
    open.value = false;
  };

  scope.onActivate(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (open.value && !wrapRef.current?.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !open.value || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      close();
      prefsRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  });

  return (
    <div class="zwp-map__toolbar-wrap" ref={wrapRef}>
      <div class="zwp-map__float zwp-map__toolbar" role="toolbar" aria-label="マップの表示">
        <button
          type="button"
          class="zwp-map__box-tool"
          aria-label="範囲選択"
          data-zwp-tip="ドラッグでページをまとめて選択。Shift+ドラッグでも選べます"
          data-zwp-tip-keys={SHORTCUTS.boxSelect}
          aria-keyshortcuts={SHORTCUTS.boxSelect}
          aria-pressed={boxOn}
          hidden={readOnly}
          on:click={props.onToggleBox}
        >
          <ExtraGlyph name="select-box" />
          <span class="zwp-map__layout-text">範囲選択</span>
        </button>
        <i class="zwp-sep" hidden={readOnly} />
        <button
          type="button"
          class="zwp-map__layout"
          aria-label="横型レイアウト"
          data-zwp-tip="横型レイアウトに切り替え"
          aria-pressed={horizontal}
          on:click={() => {
            map.orientation.value = "horizontal";
          }}
        >
          <ExtraGlyph name="layout-horizontal" />
          <span class="zwp-map__layout-text">横型</span>
        </button>
        <button
          type="button"
          class="zwp-map__layout"
          aria-label="縦型レイアウト"
          data-zwp-tip="縦型レイアウトに切り替え"
          aria-pressed={vertical}
          on:click={() => {
            map.orientation.value = "vertical";
          }}
        >
          <ExtraGlyph name="layout-vertical" />
          <span class="zwp-map__layout-text">縦型</span>
        </button>
        <i class="zwp-sep" />
        <button
          type="button"
          ref={prefsRef}
          class="zwp-map__prefs"
          aria-label="表示設定"
          data-zwp-tip="ノードの幅や名前の表示を変える"
          aria-expanded={expanded}
          aria-controls="zwp-map-settings"
          on:click={() => {
            open.value = !open.value;
          }}
        >
          <Glyph store={store} name="sliders" />
          <span class="zwp-map__layout-text">表示設定</span>
          <Glyph store={store} name="chevron-down" class="zwp-map__caret" />
        </button>
        <LegendButton store={store} />
        <i class="zwp-sep" />
        <button
          type="button"
          class="zwp-icon-button zwp-map__expand"
          data-zwp-tip={expandTitle}
          aria-label={expandTitle}
          disabled={props.noBranches}
          on:click={() => props.onFoldAll(props.anyClosed.value)}
        >
          <span class="zwp-map__expand-icon" hidden={showCollapse}>
            <ExtraGlyph name="expand-all" />
          </span>
          <span class="zwp-map__expand-icon" hidden={showExpand}>
            <ExtraGlyph name="collapse-all" />
          </span>
        </button>
        <button
          type="button"
          class="zwp-icon-button zwp-map__spread-all"
          data-zwp-tip={spreadTitle}
          aria-label={spreadTitle}
          hidden={props.noCollections}
          on:click={() => props.onSpreadAll(props.anyGathered.value)}
        >
          <span class="zwp-map__expand-icon" hidden={showGather}>
            <ExtraGlyph name="spread" />
          </span>
          <span class="zwp-map__expand-icon" hidden={props.anyGathered}>
            <CollectionStackGlyph />
          </span>
        </button>
      </div>
      <Show when={open}>
        {() => (
          <DisplaySettings
            map={map}
            anyClosed={props.anyClosed}
            noCollections={props.noCollections}
            onFoldAll={props.onFoldAll}
            onSpreadAll={props.onSpreadAll}
            onClose={close}
          />
        )}
      </Show>
    </div>
  );
}
