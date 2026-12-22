import { commandState, type Command } from "../commands/command-state.js";
import { computed, For, getScope, Show, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { NodeIcon } from "../icons/node-icon.js";
import { BulkBar } from "../marks/bulk-bar.js";
import { markCardStyle, markColorStyle, markNamesSuffix } from "../marks/mark-colors.js";
import { HiddenMarks, MarkBar, MarkNames } from "../marks/mark-parts.js";
import { marksState, type MarksState } from "../marks/marks-state.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { isTyping } from "../ui/keyboard.js";
import {
  activePath,
  anchorCamera,
  autoCamera,
  centerOn,
  computeLayout,
  fitCamera,
  minimapViewport,
  pinchCamera,
  revealCamera,
  stageResizeAction,
  viewportFor,
  zoomCamera,
  type Camera,
  type MapGeometry,
  type PinchPoint,
  type Point,
  type Size,
  type Viewport,
} from "./layout.js";
import { ExtraGlyph } from "./map-glyphs.js";
import { MapScope } from "./map-scope.js";
import { MapToolbar } from "./map-toolbar.js";
import {
  branchIds,
  collectionIds,
  mapState,
  nodeName,
  relativePath,
  spreadColumns,
  SPREAD_MEMBER_LIMIT,
  type MapState,
  type VisibleCollection,
  type VisiblePage,
} from "./map-state.js";
import { CollectionStackGlyph, formatCount } from "../collections/collection-glyph.js";
import { treeState } from "../tree/tree-state.js";
import { SHORTCUTS } from "../ui/shortcuts.js";

const NARROW_SCREEN = 650;
const COMPACT_SCREEN = "(max-width: 960px)";
const DRAG_THRESHOLD = 4;
/** A finger moves a little on every tap, so a selection box starts later on touch. */
const TOUCH_BOX_THRESHOLD = 8;
/** A selection box held this close to the edge pans the map, by up to EDGE_SPEED px a frame. */
const EDGE_ZONE = 30;
const EDGE_SPEED = 14;
/** Height the bulk bar takes below the toolbar on wide screens. */
const BULK_BAR_ROW = 52;
/** Height the chip that names the narrowed branch takes below the toolbar on narrow screens. */
const SCOPE_ROW = 44;
const KEY_PAN = 50;

interface MapContext {
  store: PlannerStore;
  map: MapState;
  marks: MarksState;
  /** A click on a node: selects it, or adds and removes it with Shift, Ctrl or Cmd. */
  pick(id: string, event: MouseEvent): void;
  geometry: ReadonlySignal<MapGeometry | null>;
  hot: ReadonlySignal<ReadonlySet<string>>;
  /** The selection as drawn on the map: a page inside a collection is shown by its collection node. */
  focus: ReadonlySignal<string>;
  fold(id: string): void;
  /** Spreads a collection into its member pages, or gathers it back into one stack. */
  spread(id: string): void;
  narrow: ReadonlySignal<boolean>;
}

/**
 * One map node for a collection. Gathered, it is a stacked card with a label and member count.
 * Spread, it is a frame that holds one tile per member page, so the tree layout still places a single node.
 */
function MapCollectionView(props: { ctx: MapContext; item: ReadonlySignal<VisibleCollection> }) {
  const { ctx, item } = props;
  const { store, map } = ctx;
  const id = item.value.id;
  const name = computed(() => nodeName(item.value.collection, map.view.value.full));
  const count = computed(() => item.value.collection.pages.length);
  const countText = computed(() => formatCount(count.value) + " ページ");
  const own = computed(() => ctx.marks.marksOf(id));
  const colored = computed(() => ctx.marks.mapMarksOf(id));
  const showNames = computed(() => map.view.value.markNames);
  const accessibleName = computed(() => {
    const c = item.value.collection;
    const title = name.value === c.title ? c.title : name.value + "（" + c.title + "）";
    return title + "、コレクション、" + countText.value + markNamesSuffix(own.value);
  });
  const open = computed(() => item.value.open && count.value > 0);
  const gathered = computed(() => !open.value);
  const chosen = computed(() => store.selection.value.has(id));
  const holds = computed(() => !chosen.value && ctx.marks.holders.value.has(id));
  const dim = computed(() => {
    const lit = ctx.marks.lit.value;
    return Boolean(lit && !lit.has(id) && !(open.value && item.value.collection.pages.some((page) => lit.has(page.id))));
  });
  const hiddenMarks = computed(() => ctx.marks.hiddenMarks(item.value.collection, open.value ? SPREAD_MEMBER_LIMIT : 0));
  const pressed = computed(() => (chosen.value ? "true" : "false"));
  const placed = computed(() => ctx.geometry.value?.nodes.get(id));
  const className = computed(
    () =>
      "zwp-node zwp-node--collection" +
      (open.value ? " zwp-node--spread" : "") +
      (chosen.value ? " zwp-node--chosen" : "") +
      (holds.value ? " zwp-node--holds" : "") +
      (placed.value?.stack ? " zwp-node--stack" : "") +
      (count.value === 0 ? " zwp-node--empty" : "") +
      (colored.value.length ? " zwp-node--marked" : "") +
      (dim.value ? " zwp-node--dim" : "") +
      (ctx.hot.value.has(id) ? " zwp-node--path" : ""),
  );
  const style = computed(() => {
    const p = placed.value;
    return { ...(p ? { left: p.x + "px", top: p.y + "px" } : { visibility: "hidden" }), ...markCardStyle(colored.value) };
  });
  const title = computed(() => item.value.collection.title + "  " + countText.value + markNamesSuffix(own.value));
  const members = computed(() => (open.value ? item.value.collection.pages.slice(0, SPREAD_MEMBER_LIMIT) : []));
  const rest = computed(() => (open.value ? Math.max(0, count.value - SPREAD_MEMBER_LIMIT) : 0));
  const restText = computed(() => "ほか " + formatCount(rest.value) + " ページ");
  const hasRest = computed(() => rest.value > 0);
  const gridStyle = computed(() => ({
    "--zwp-spread-columns": String(spreadColumns(count.value, map.orientation.value, ctx.narrow.value)),
  }));
  const hidePath = computed(() => !map.view.value.paths);
  const hasMembers = computed(() => count.value > 0);
  const expanded = computed(() => (open.value ? "true" : "false"));
  const toggleLabel = computed(() => "「" + name.value + "」" + (open.value ? "のページをまとめる" : "の " + countText.value + "を展開"));
  return (
    <div class={className} data-node-id={id} data-node-kind="collection" style={style}>
      <span class="zwp-node__layer zwp-node__layer--back" aria-hidden="true" />
      <span class="zwp-node__layer zwp-node__layer--mid" aria-hidden="true" />
      <button
        type="button"
        class="zwp-node__card"
        data-zwp-tip={title}
        data-zwp-tip-slow
        aria-label={accessibleName}
        aria-pressed={pressed}
        on:click={(event) => ctx.pick(id, event)}
      >
        <CollectionStackGlyph class="zwp-node__icon zwp-node__stack-icon" />
        <span class="zwp-node__copy">
          <span class="zwp-node__label">{name}</span>
          <span class="zwp-node__count">{countText}</span>
          <MarkNames marks={colored} on={showNames} />
        </span>
        <MarkBar marks={colored} />
      </button>
      <HiddenMarks hidden={hiddenMarks} />
      <Show when={open}>
        {() => (
          <div class="zwp-spread" style={gridStyle} role="group" aria-label={countText}>
            <For each={members} by={(page) => page.id}>
              {(page) => {
                const memberId = page.value.id;
                const active = computed(() => store.selection.value.has(memberId));
                const marks = computed(() => ctx.marks.marksOf(memberId));
                const colored = computed(() => ctx.marks.mapMarksOf(memberId));
                const names = computed(() => markNamesSuffix(marks.value));
                const faded = computed(() => Boolean(ctx.marks.lit.value && !ctx.marks.lit.value.has(memberId)));
                return (
                  <button
                    type="button"
                    class={computed(
                      () =>
                        "zwp-spread__page" +
                        (active.value ? " zwp-spread__page--chosen" : "") +
                        (colored.value.length ? " zwp-spread__page--marked" : "") +
                        (faded.value ? " zwp-spread__page--dim" : ""),
                    )}
                    style={computed(() => markCardStyle(colored.value))}
                    data-member-id={memberId}
                    data-zwp-tip-slow
                    data-zwp-tip={computed(() => page.value.title + "  " + page.value.path + names.value)}
                    aria-pressed={computed(() => (active.value ? "true" : "false"))}
                    on:click={(event) => ctx.pick(memberId, event)}
                  >
                    <span class="zwp-spread__label">{computed(() => nodeName(page.value, map.view.value.full))}</span>
                    <span class="zwp-spread__path" hidden={hidePath}>
                      {computed(() => relativePath(page.value.path, false))}
                    </span>
                    <MarkNames marks={colored} on={showNames} />
                    <span class="zwp-visually-hidden">{names}</span>
                    <MarkBar marks={colored} />
                  </button>
                );
              }}
            </For>
            <Show when={hasRest}>
              {() => (
                <button type="button" class="zwp-spread__page zwp-spread__rest" on:click={() => store.select(id)}>
                  <span class="zwp-spread__label">{restText}</span>
                  <span class="zwp-spread__path">一覧で見る</span>
                </button>
              )}
            </Show>
          </div>
        )}
      </Show>
      <Show when={hasMembers}>
        {() => (
          <button
            type="button"
            class="zwp-node__toggle zwp-node__toggle--spread"
            aria-expanded={expanded}
            aria-label={toggleLabel}
            data-zwp-tip={toggleLabel}
            on:click={() => ctx.spread(id)}
          >
            <span class="zwp-node__toggle-icon" hidden={open}>
              <ExtraGlyph name="spread" />
            </span>
            <span class="zwp-node__toggle-icon" hidden={gathered}>
              <CollectionStackGlyph />
            </span>
          </button>
        )}
      </Show>
    </div>
  );
}

function MapNodeView(props: { ctx: MapContext; item: ReadonlySignal<VisiblePage> }) {
  const { ctx, item } = props;
  const { store, map } = ctx;
  const id = item.value.id;
  // Keyed by page id: the same id can be the root in one project and a child in another.
  const isRoot = computed(() => item.value.parentId === null);
  const name = computed(() => nodeName(item.value.node, map.view.value.full));
  const own = computed(() => ctx.marks.marksOf(id));
  const colored = computed(() => ctx.marks.mapMarksOf(id));
  const showNames = computed(() => map.view.value.markNames);
  const title = computed(() => item.value.node.title + "  " + item.value.node.path + markNamesSuffix(own.value));
  const accessibleName = computed(() => {
    const node = item.value.node;
    return (name.value === node.title ? node.title : name.value + "（" + node.title + "）") + markNamesSuffix(own.value);
  });
  const path = computed(() => relativePath(item.value.node.path, isRoot.value));
  const hidePath = computed(() => !map.view.value.paths);
  const chosen = computed(() => store.selection.value.has(id));
  const dim = computed(() => Boolean(ctx.marks.lit.value && !ctx.marks.lit.value.has(id)));
  const hiddenMarks = computed(() =>
    item.value.branch && !item.value.open ? ctx.marks.hiddenMarks(item.value.node) : { marks: [], count: 0 },
  );
  const pressed = computed(() => (chosen.value ? "true" : "false"));
  const placed = computed(() => ctx.geometry.value?.nodes.get(id));
  const className = computed(
    () =>
      "zwp-node" +
      (isRoot.value ? " zwp-node--root" : "") +
      (colored.value.length ? " zwp-node--marked" : "") +
      (dim.value ? " zwp-node--dim" : "") +
      (chosen.value ? " zwp-node--chosen" : "") +
      (placed.value?.stack ? " zwp-node--stack" : "") +
      (ctx.hot.value.has(id) ? " zwp-node--path" : ""),
  );
  const style = computed(() => {
    const p = placed.value;
    return { ...(p ? { left: p.x + "px", top: p.y + "px" } : { visibility: "hidden" }), ...markCardStyle(colored.value) };
  });
  const icon = computed(() => [{ icon: item.value.node.icon ?? "" }]);
  const branch = computed(() => item.value.branch);
  const expanded = computed(() => (item.value.open ? "true" : "false"));
  const collapsed = computed(() => !item.value.open);
  const open = computed(() => item.value.open);
  const toggleLabel = computed(() => name.value + "の下層を" + (item.value.open ? "折りたたむ" : "展開"));
  return (
    <div class={className} data-node-id={id} style={style}>
      <button
        type="button"
        class="zwp-node__card"
        data-zwp-tip={title}
        data-zwp-tip-slow
        aria-label={accessibleName}
        aria-pressed={pressed}
        on:click={(event) => ctx.pick(id, event)}
      >
        <For each={icon} by={(entry) => entry.icon}>
          {(entry) => <NodeIcon store={store} id={entry.value.icon || undefined} class="zwp-node__icon" />}
        </For>
        <span class="zwp-node__copy">
          <span class="zwp-node__label">{name}</span>
          <span class="zwp-node__path" hidden={hidePath}>
            {path}
          </span>
          <MarkNames marks={colored} on={showNames} />
        </span>
        <MarkBar marks={colored} />
      </button>
      <HiddenMarks hidden={hiddenMarks} />
      <Show when={branch}>
        {() => (
          <button
            type="button"
            class="zwp-node__toggle"
            aria-expanded={expanded}
            aria-label={toggleLabel}
            data-zwp-tip={toggleLabel}
            on:click={() => ctx.fold(id)}
          >
            <span class="zwp-node__toggle-icon" hidden={collapsed}>
              <Glyph store={store} name="minus" />
            </span>
            <span class="zwp-node__toggle-icon" hidden={open}>
              <Glyph store={store} name="plus" />
            </span>
          </button>
        )}
      </Show>
    </div>
  );
}

function Minimap(props: {
  ctx: MapContext;
  camera: ReadonlySignal<Camera>;
  stage: ReadonlySignal<Size>;
  onJump(point: { x: number; y: number }): void;
}) {
  const { ctx, camera, stage } = props;
  const svgRef: { current: SVGSVGElement | null } = { current: null };
  const viewBox = computed(() => {
    const box = ctx.geometry.value?.box ?? { w: 1, h: 1 };
    return `-32 -32 ${box.w + 64} ${box.h + 64}`;
  });
  const rects = computed(() => {
    const g = ctx.geometry.value;
    if (!g) return [];
    return g.order.map((id) => g.nodes.get(id)!);
  });
  const view = computed(() => minimapViewport(camera.value, ctx.geometry.value?.box ?? { w: 1, h: 1 }, stage.value));
  const vx = computed(() => String(view.value.x));
  const vy = computed(() => String(view.value.y));
  const vw = computed(() => String(view.value.width));
  const vh = computed(() => String(view.value.height));
  let dragging = false;
  const jump = (event: PointerEvent) => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    props.onJump({ x: point.x, y: point.y });
  };
  return (
    <div
      class="zwp-map__float zwp-minimap"
      data-zwp-tip="クリックした場所へ移動"
      on:pointerdown={(event) => {
        if (event.button !== 0) return;
        dragging = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event);
      }}
      on:pointermove={(event) => {
        if (dragging) jump(event);
      }}
      on:pointerup={() => {
        dragging = false;
      }}
      on:pointercancel={() => {
        dragging = false;
      }}
    >
      <svg ref={svgRef} viewBox={viewBox} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <For each={rects} by={(node) => node.id}>
          {(node) => {
            const id = node.value.id;
            const chosen = computed(
              () => ctx.store.selection.value.has(id) || (ctx.marks.holders.value.has(id) && !ctx.map.spread.value.has(id)),
            );
            const fill = computed(() => {
              const on = ctx.marks.highlight.value;
              const mark = chosen.value ? undefined : ctx.marks.mapMarksOf(id).find((m) => !on.size || on.has(m.id));
              return mark ? { fill: "var(--zwp-mark)", ...markColorStyle(mark.color) } : {};
            });
            const cls = computed(
              () =>
                "zwp-minimap__node" +
                (node.value.parentId === null ? " zwp-minimap__node--root" : "") +
                (chosen.value ? " zwp-minimap__node--chosen" : "") +
                (ctx.store.collections.value.has(node.value.id) ? " zwp-minimap__node--collection" : ""),
            );
            return (
              <rect
                class={cls}
                style={fill}
                x={computed(() => String(node.value.x))}
                y={computed(() => String(node.value.y))}
                width={computed(() => String(node.value.w))}
                height={computed(() => String(node.value.h))}
                rx="7"
              />
            );
          }}
        </For>
        <rect class="zwp-minimap__view" x={vx} y={vy} width={vw} height={vh} />
      </svg>
    </div>
  );
}

/** Sitemap canvas: tree layout, connectors, pan and zoom, minimap and display settings. */
export function MapStage(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const map = mapState(store);
  const branch = treeState(store);
  const rootRef: { current: HTMLDivElement | null } = { current: null };
  const surfaceRef: { current: HTMLDivElement | null } = { current: null };
  const worldRef: { current: HTMLDivElement | null } = { current: null };

  const marks = marksState(store);
  const boxRef: { current: HTMLDivElement | null } = { current: null };
  const tallyRef: { current: HTMLDivElement | null } = { current: null };
  const visible = map.visible;
  const entries = computed(() => visible.value.entries);
  const geometry = signal<MapGeometry | null>(null);
  const stage = signal<Size>({ w: 1, h: 1 });
  const narrow = signal(typeof window !== "undefined" && window.innerWidth <= NARROW_SCREEN);
  const fontEpoch = signal(0);
  const spreadEpoch = signal(0);
  const camera = map.camera;
  // Effects read the camera and stage through these mirrors so writing them never re-triggers the effect.
  let cam = camera.value;
  let stageNow: Size = { w: 1, h: 1 };
  const writeCamera = (next: Camera) => {
    cam = next;
    camera.value = next;
  };

  // Plain mirrors: read inside effects without subscribing to them.
  let current: MapGeometry | null = null;
  let selectedNow = store.index.value.get(store.selectedId.value)?.collectionId ?? store.selectedId.value;
  let lastView = "";
  let lastOrientation = "";
  let pendingReveal: string | null = null;
  let anchorId: string | null = null;
  // Set when the details panel leaves a docked mode: the canvas it uncovers keeps the current camera (R07).
  let undocking = false;
  let spreadAnchor: string | null = null;
  let namesShown = false;
  // True while the selection tool is on: the bulk bar needs its row above the map.
  let boxRow = false;
  // True while the map shows only one branch: narrow screens need a row for the chip that names it.
  let scopeRow = false;
  // A selection made by clicking or boxing nodes on the map must not move the map under the pointer.
  let quietFocus: string | null = null;
  // Set while a selection box is drawn; keeps the box on its nodes when the camera moves.
  let redrawBox: (() => void) | null = null;

  const viewport = () => {
    const el = rootRef.current;
    const w = el?.clientWidth || stageNow.w;
    const h = el?.clientHeight || stageNow.h;
    const isNarrow = window.innerWidth <= NARROW_SCREEN;
    const row = isNarrow ? (scopeRow ? SCOPE_ROW : 0) : boxRow ? BULK_BAR_ROW : 0;
    return viewportFor(w, h, globalThis.matchMedia?.(COMPACT_SCREEN).matches ?? false, row);
  };
  /** The automatic view of the current layout. */
  const settle = (geometry: MapGeometry, view: Viewport, narrowScreen: boolean) =>
    writeCamera(autoCamera(geometry, view, selectedNow, { narrowScreen, readable: scopeRow && !map.showAll }));
  const setCamera = (next: Camera, byUser = true) => {
    if (byUser) map.autoFit = false;
    writeCamera(next);
    redrawBox?.();
  };
  const fit = () => {
    if (!current) return;
    map.autoFit = true;
    map.showAll = true;
    writeCamera(fitCamera(current.box, viewport()));
  };
  const reveal = (id: string) => {
    const node = current?.nodes.get(id);
    if (!node) return;
    // A selected page inside a spread collection: reveal its tile, not the whole (often huge) frame.
    const tile =
      store.selectedId.value === id
        ? null
        : worldRef.current?.querySelector<HTMLElement>(`[data-member-id="${CSS.escape(store.selectedId.value)}"]`);
    const target = tile ? { x: node.x + tile.offsetLeft, y: node.y + tile.offsetTop, w: tile.offsetWidth, h: tile.offsetHeight } : node;
    const next = revealCamera(cam, target, viewport());
    if (next) setCamera(next);
  };
  const zoomBy = (factor: number, px?: number, py?: number) => {
    const v = viewport();
    setCamera(zoomCamera(cam, cam.scale * factor, px ?? v.cx, py ?? v.cy));
  };

  const focus = computed(() => {
    const id = store.selectedId.value;
    return store.index.value.get(id)?.collectionId ?? id;
  });
  const plainLinks = computed(() => store.selection.value.size > 1 || marks.lit.value !== null);
  const hot = computed(() => {
    const g = geometry.value;
    // A path is drawn to one page; with several selected, or marks highlighted, it would only add noise.
    return g && !plainLinks.value ? activePath(g, focus.value) : new Set<string>();
  });
  const links = computed(() => {
    const g = geometry.value;
    if (!g) return [];
    const path = hot.value;
    const selected = plainLinks.value ? null : focus.value;
    const groups = store.collections.value;
    // The root-to-selection path and the selection's own children; active links draw last, on top.
    // Links to collections are dashed: they group pages, they are not a page-to-page hierarchy.
    return g.connectors
      .map((c) => ({ ...c, hot: path.has(c.id) || c.parentId === selected, group: groups.has(c.id) }))
      .sort((a, b) => Number(a.hot) - Number(b.hot));
  });

  const isFolded = (id: string) => {
    const entry = store.index.value.get(id) ?? store.collections.value.get(id);
    return Boolean(entry?.ancestry.slice(0, -1).some((above) => map.closed.value.has(above)));
  };
  const fold = (id: string) => {
    const closed = new Set(map.closed.value);
    if (closed.has(id)) closed.delete(id);
    else closed.add(id);
    anchorId = id;
    map.setClosed(closed);
    // Several selected nodes stay selected; the bulk bar says how many are folded away.
    if (store.selection.value.size > 1) return;
    const ancestry = (store.index.value.get(store.selectedId.value) ?? store.collections.value.get(store.selectedId.value))?.ancestry ?? [];
    if (ancestry.slice(0, -1).some((a) => closed.has(a))) store.select(id);
  };
  const foldAll = (open: boolean) => {
    const root = branch.root.value;
    let closed = new Set(open ? [] : branchIds(root));
    if (!open && closed.size === 0 && (root.children?.length || root.collections?.length)) closed = new Set([root.id]);
    map.setClosed(closed);
    if (store.selection.value.size > 1) return;
    const ancestry = (store.index.value.get(store.selectedId.value) ?? store.collections.value.get(store.selectedId.value))?.ancestry ?? [];
    const firstClosed = ancestry.slice(0, -1).find((a) => closed.has(a));
    if (firstClosed) store.select(firstClosed);
  };
  const spread = (id: string) => {
    const next = new Set(map.spread.value);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    anchorId = id;
    spreadAnchor = id;
    map.setSpread(next);
  };
  const allCollections = computed(() => collectionIds(branch.root.value));
  const anyGathered = computed(() => allCollections.value.some((id) => !map.spread.value.has(id)));
  const noCollections = computed(() => allCollections.value.length === 0);
  const spreadAll = (open: boolean) => {
    const next = new Set(map.spread.value);
    for (const id of allCollections.value) {
      if (open) next.add(id);
      else next.delete(id);
    }
    map.setSpread(next);
  };
  const keepCamera = (change: () => void) => {
    const before = focus.value;
    change();
    if (focus.value !== before) quietFocus = focus.value;
  };
  const pick = (id: string, event: MouseEvent) => {
    if (event.shiftKey || event.metaKey || event.ctrlKey) keepCamera(() => marks.pick(id, event));
    else marks.pick(id, event);
    // With the tool on, Space pans the map. A focused card would take it as a click.
    if (marks.boxTool.value && event.detail) surfaceRef.current?.focus({ preventScroll: true });
  };
  const ctx: MapContext = { store, map, marks, pick, geometry, hot, focus, fold, spread, narrow };

  scope.effect(() => map.ensure());

  let lastDock = store.dock.value;
  scope.effect(() => {
    const dock = store.dock.value;
    const previous = lastDock;
    lastDock = dock;
    if (!store.rightOpen.value || (previous !== "right" && previous !== "bottom")) return;
    if (dock !== "float" && dock !== "minimized") return;
    undocking = true;
    // Only the resize this undock causes is exempt; forget the mark if no resize follows.
    requestAnimationFrame(() => requestAnimationFrame(() => (undocking = false)));
  });

  // Selection from anywhere: open the map path to it, then reveal it if it is off screen. Each view has its
  // own folds, so the path is also opened when the map narrows, widens or changes project.
  let firstSelection = true;
  let selectionView = map.viewKey.value;
  let wasSeveral = false;
  scope.effect(() => {
    const id = focus.value;
    const view = map.viewKey.value;
    const moved = view !== selectionView;
    selectionView = view;
    const several = store.selection.value.size > 1;
    const quiet = quietFocus === id;
    quietFocus = null;
    // Folding leaves a group selected. If one of its folded pages is then chosen alone, it must show.
    const alone = wasSeveral && !several;
    wasSeveral = several;
    if (id === selectedNow && !firstSelection && !moved && !(alone && isFolded(id))) return;
    const chosen = id !== selectedNow;
    selectedNow = id;
    if (firstSelection) {
      firstSelection = false;
      return;
    }
    if ((several || quiet) && !moved) return;
    const entry = store.index.value.get(id) ?? store.collections.value.get(id);
    if (!entry) return;
    const closed = map.closed.value;
    const blocked = entry.ancestry.slice(0, -1).filter((a) => closed.has(a));
    if (blocked.length) {
      const next = new Set(closed);
      blocked.forEach((a) => next.delete(a));
      if (chosen || !moved) pendingReveal = id;
      anchorId = id;
      map.setClosed(next);
    } else if (!moved) reveal(id);
    else if (chosen) pendingReveal = id;
  });

  // Layout: measure the rendered nodes, place them, then settle the camera.
  scope.effect(() => {
    const { tree } = visible.value;
    const view = map.view.value;
    const orientation = map.orientation.value;
    const isNarrow = narrow.value;
    const viewKey = map.viewKey.value;
    scopeRow = branch.narrowed.value;
    void fontEpoch.value;
    void spreadEpoch.value;
    void view;
    const world = worldRef.current;
    if (!world) return;
    const sizes = new Map<string, Size>();
    for (const el of world.querySelectorAll<HTMLElement>("[data-node-id]")) {
      sizes.set(el.dataset.nodeId!, { w: el.offsetWidth, h: el.offsetHeight });
    }
    const next = computeLayout(tree, sizes, { orientation, narrow: isNarrow, wide: map.spread.value });
    const previous = current;
    const reset = viewKey !== lastView || orientation !== lastOrientation;
    if (reset) map.showAll = false;
    lastView = viewKey;
    lastOrientation = orientation;
    current = next;
    const v = viewport();
    stageNow = { w: v.w, h: v.h };
    stage.value = stageNow;
    if (reset || map.autoFit || !previous) {
      map.autoFit = true;
      settle(next, v, isNarrow);
    } else {
      const id = anchorId && previous.nodes.has(anchorId) && next.nodes.has(anchorId) ? anchorId : selectedNow;
      const before = previous.nodes.get(id) ?? previous.nodes.get(next.order[0]);
      const after = next.nodes.get(id) ?? next.nodes.get(next.order[0]);
      if (before && after) writeCamera(anchorCamera(cam, before, after));
    }
    anchorId = null;
    geometry.value = next;
    if (pendingReveal) {
      const id = pendingReveal;
      pendingReveal = null;
      reveal(id);
    }
  });

  // Member tiles mount after the layout effect has measured, so a spread change is measured once more
  // when the tiles are in the DOM; the toggled collection stays the camera anchor for that pass too.
  scope.effect(() => {
    void map.spread.value;
    void map.orientation.value;
    void narrow.value;
    queueMicrotask(() => {
      if (scope.abortSignal.aborted) return;
      anchorId = spreadAnchor;
      spreadAnchor = null;
      spreadEpoch.value = spreadEpoch.value + 1;
    });
  });

  // Printed mark names change node heights, and they mount after the layout effect has measured.
  scope.effect(() => {
    void marks.legend.value;
    void marks.marked.value;
    void marks.hiddenOnMap.value;
    if (!map.view.value.markNames && !namesShown) return;
    namesShown = map.view.value.markNames;
    queueMicrotask(() => {
      if (!scope.abortSignal.aborted) spreadEpoch.value = spreadEpoch.value + 1;
    });
  });

  // The fitted view leaves a row for the bulk bar while the tool is on.
  scope.effect(() => {
    boxRow = marks.boxTool.value;
    if (map.autoFit && current) settle(current, viewport(), narrow.value);
  });

  scope.onActivate(() => {
    const root = rootRef.current!;
    const surface = surfaceRef.current!;
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    const bumpFonts = () => {
      fontEpoch.value = fontEpoch.value + 1;
    };
    fonts?.ready.then(() => {
      if (!scope.abortSignal.aborted) bumpFonts();
    });
    fonts?.addEventListener("loadingdone", bumpFonts);

    let compact = globalThis.matchMedia?.(COMPACT_SCREEN).matches ?? false;
    const observer = new ResizeObserver(() => {
      const w = root.clientWidth;
      const h = root.clientHeight;
      if (w === stageNow.w && h === stageNow.h) return;
      stageNow = { w, h };
      stage.value = stageNow;
      const nowCompact = globalThis.matchMedia?.(COMPACT_SCREEN).matches ?? false;
      // While the camera is still auto-fitted, any stage resize (window, panel toggle, dock,
      // splitter) refits; once the user has panned or zoomed the camera is kept.
      const action = stageResizeAction({ autoFit: map.autoFit, compactChanged: nowCompact !== compact, undocking, compact: nowCompact });
      undocking = false;
      compact = nowCompact;
      map.autoFit = action.autoFit;
      const isNarrow = window.innerWidth <= NARROW_SCREEN;
      if (isNarrow !== narrow.value) narrow.value = isNarrow;
      if (action.refit && current) settle(current, viewport(), isNarrow);
    });
    observer.observe(root);

    // Set while a Safari gesture (trackpad or touch pinch) is in progress.
    let gestureScale: number | null = null;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 20 : event.deltaMode === 2 ? 400 : 1;
      if (event.ctrlKey || event.metaKey) {
        // The same trackpad pinch may also arrive as Safari gesture events, which zoom on their own.
        if (gestureScale !== null) return;
        const rect = surface.getBoundingClientRect();
        const delta = Math.max(-200, Math.min(200, event.deltaY * unit));
        // Trackpad pinches arrive as small ctrl+wheel deltas; mouse wheels as large steps.
        const rate = event.ctrlKey && Math.abs(event.deltaY) < 40 ? 0.009 : 0.0018;
        zoomBy(Math.exp(-delta * rate), event.clientX - rect.x, event.clientY - rect.y);
        return;
      }
      const dx = (event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX) * unit;
      const dy = (event.shiftKey && !event.deltaX ? 0 : event.deltaY) * unit;
      setCamera({ ...cam, x: cam.x - dx, y: cam.y - dy });
    };
    surface.addEventListener("wheel", onWheel, { passive: false });

    // Drag to pan with one pointer, pinch to zoom with two. A gesture that starts on a node does not select it.
    const pointers = new Map<number, { x: number; y: number }>();
    let drag: { id: number; x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
    let pinch: PinchPoint | null = null;
    let gestured = false;
    let suppressClick = false;
    const pinchPoint = (): PinchPoint => {
      const rect = surface.getBoundingClientRect();
      const [a, b] = [...pointers.values()];
      return { x: (a.x + b.x) / 2 - rect.x, y: (a.y + b.y) / 2 - rect.y, distance: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const capture = (id: number) => {
      try {
        surface.setPointerCapture(id);
      } catch {
        // The pointer is already gone; its pointerup or pointercancel ends it.
      }
    };
    const startDrag = (id: number, moved: boolean) => {
      const p = pointers.get(id)!;
      drag = { id, x: p.x, y: p.y, cx: cam.x, cy: cam.y, moved };
    };

    // Drawing a selection box, with the 範囲選択 tool or Shift. The preview only toggles classes on the
    // elements measured when the box starts; the selection itself changes once, on release.
    interface BoxTarget {
      id: string;
      el: HTMLElement;
      left: number;
      top: number;
      right: number;
      bottom: number;
      hit: boolean;
    }
    let box: {
      id: number;
      start: Point;
      now: Point;
      /** The fixed corner, in map coordinates, so panning keeps it on the same spot. */
      from: Point;
      add: boolean;
      threshold: number;
      targets: BoxTarget[] | null;
      frame: number;
    } | null = null;
    let spaceDown = false;
    const stagePoint = (event: PointerEvent): Point => {
      const rect = surface.getBoundingClientRect();
      return { x: event.clientX - rect.x, y: event.clientY - rect.y };
    };
    const toWorld = (p: Point): Point => ({ x: (p.x - cam.x) / cam.scale, y: (p.y - cam.y) / cam.scale });
    const boxTargets = (): BoxTarget[] => {
      const rect = surface.getBoundingClientRect();
      const cards = worldRef.current!.querySelectorAll<HTMLElement>(".zwp-node__card, .zwp-spread__page[data-member-id]");
      return [...cards].map((card) => {
        const node = card.dataset.memberId ? card : card.closest<HTMLElement>("[data-node-id]")!;
        const r = card.getBoundingClientRect();
        const a = toWorld({ x: r.left - rect.x, y: r.top - rect.y });
        const b = toWorld({ x: r.right - rect.x, y: r.bottom - rect.y });
        return {
          id: node.dataset.memberId ?? node.dataset.nodeId!,
          el: node,
          left: a.x,
          top: a.y,
          right: b.x,
          bottom: b.y,
          hit: false,
        };
      });
    };
    const boxedIds = () => {
      const p = toWorld(box!.now);
      const { from } = box!;
      const [left, right] = from.x < p.x ? [from.x, p.x] : [p.x, from.x];
      const [top, bottom] = from.y < p.y ? [from.y, p.y] : [p.y, from.y];
      const ids = box!.targets!.filter((t) => t.left < right && t.right > left && t.top < bottom && t.bottom > top).map((t) => t.id);
      return { left, right, top, bottom, ids };
    };
    const drawBox = () => {
      if (!box?.targets) return;
      const { left, right, top, bottom, ids } = boxedIds();
      const next = new Set(box.add ? [...store.selection.value, ...ids] : ids);
      for (const target of box.targets) {
        const hit = next.has(target.id);
        if (hit === target.hit) continue;
        target.hit = hit;
        target.el.classList.toggle("zwp-map__hit", hit);
      }
      const frame = boxRef.current!;
      frame.hidden = false;
      frame.style.left = left * cam.scale + cam.x + "px";
      frame.style.top = top * cam.scale + cam.y + "px";
      frame.style.width = (right - left) * cam.scale + "px";
      frame.style.height = (bottom - top) * cam.scale + "px";
      const tally = tallyRef.current!;
      tally.hidden = false;
      tally.textContent = marks.countText(next);
      tally.style.left = Math.max(0, Math.min(box.now.x + 14, stageNow.w - tally.offsetWidth - 8)) + "px";
      tally.style.top = Math.max(0, Math.min(box.now.y + 14, stageNow.h - tally.offsetHeight - 8)) + "px";
    };
    const panAtEdge = () => {
      if (!box?.targets) return;
      const speed = (at: number, size: number) => {
        const depth = at < EDGE_ZONE ? EDGE_ZONE - at : at > size - EDGE_ZONE ? size - EDGE_ZONE - at : 0;
        return Math.max(-EDGE_SPEED, Math.min(EDGE_SPEED, depth / 2.5));
      };
      const dx = speed(box.now.x, stageNow.w);
      const dy = speed(box.now.y, stageNow.h);
      if (dx || dy) setCamera({ ...cam, x: cam.x + dx, y: cam.y + dy });
      box.frame = requestAnimationFrame(panAtEdge);
    };
    /** Ends the box and its preview. Returns what a release would select. */
    const endBox = () => {
      if (!box) return null;
      const done = box.targets ? { ids: boxedIds().ids, add: box.add } : null;
      cancelAnimationFrame(box.frame);
      box.targets?.forEach((target) => target.el.classList.remove("zwp-map__hit"));
      box = null;
      redrawBox = null;
      boxRef.current!.hidden = true;
      tallyRef.current!.hidden = true;
      surface.classList.remove("zwp-map__surface--boxing");
      return done;
    };
    const wantsBox = (event: PointerEvent) =>
      store.canEdit.value && event.button === 0 && !spaceDown && (marks.boxTool.value || event.shiftKey);
    const onPointerDown = (event: PointerEvent) => {
      if (event.isPrimary || pointers.has(event.pointerId)) {
        // A primary pointer means no other is down: drop entries whose pointerup never reached the surface.
        pointers.clear();
        endBox();
        drag = null;
        pinch = null;
        gestured = false;
      }
      // After a gesture browsers often send no click, so the flag would swallow the next real tap.
      if (pointers.size === 0) suppressClick = false;
      if (pointers.size >= 2) return;
      // The middle button always pans, also while the selection tool is on.
      if (event.pointerType === "mouse" && event.button > 1) return;
      if (pointers.size === 0 && (event.target as Element).closest(".zwp-node__toggle")) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        if (wantsBox(event)) {
          const start = stagePoint(event);
          box = {
            id: event.pointerId,
            start,
            now: start,
            from: toWorld(start),
            add: event.shiftKey || event.metaKey || event.ctrlKey,
            threshold: event.pointerType === "touch" ? TOUCH_BOX_THRESHOLD : DRAG_THRESHOLD,
            targets: null,
            frame: 0,
          };
        } else startDrag(event.pointerId, false);
        return;
      }
      endBox();
      drag = null;
      gestured = true;
      for (const id of pointers.keys()) capture(id);
      pinch = pinchPoint();
      surface.classList.add("zwp-map__surface--dragging");
    };
    const onPointerMove = (event: PointerEvent) => {
      const p = pointers.get(event.pointerId);
      if (!p) return;
      p.x = event.clientX;
      p.y = event.clientY;
      if (pinch) {
        const next = pinchPoint();
        setCamera(pinchCamera(cam, pinch, next));
        pinch = next;
        return;
      }
      if (box?.id === event.pointerId) {
        box.now = stagePoint(event);
        if (!box.targets) {
          if (Math.hypot(box.now.x - box.start.x, box.now.y - box.start.y) < box.threshold) return;
          gestured = true;
          capture(event.pointerId);
          box.targets = boxTargets();
          redrawBox = drawBox;
          surface.classList.add("zwp-map__surface--boxing");
          box.frame = requestAnimationFrame(panAtEdge);
        }
        drawBox();
        return;
      }
      if (!drag || event.pointerId !== drag.id) return;
      const dx = p.x - drag.x;
      const dy = p.y - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        drag.moved = true;
        gestured = true;
        capture(event.pointerId);
        surface.classList.add("zwp-map__surface--dragging");
      }
      setCamera({ ...cam, x: drag.cx + dx, y: drag.cy + dy });
    };
    const onPointerEnd = (event: PointerEvent) => {
      if (!pointers.delete(event.pointerId)) return;
      pinch = null;
      if (box?.id === event.pointerId) {
        const done = endBox();
        if (done && event.type === "pointerup") {
          keepCamera(() => marks.pickBox(done.ids, done.add));
          // The press may have focused a node; Space must pan next, not click it.
          surface.focus({ preventScroll: true });
        }
      }
      if (pointers.size === 1) {
        // One finger of a pinch lifted: keep panning with the other from where it is now.
        if (!drag) startDrag(pointers.keys().next().value!, true);
        return;
      }
      if (pointers.size > 0) return;
      if (gestured) suppressClick = true;
      gestured = false;
      drag = null;
      surface.classList.remove("zwp-map__surface--dragging");
    };
    const onLostCapture = (event: PointerEvent) => {
      if (event.target === surface) onPointerEnd(event);
    };
    const onClick = (event: MouseEvent) => {
      if (marks.boxTool.value && !(event.shiftKey || event.metaKey || event.ctrlKey) && !(event.target as Element).closest(".zwp-node"))
        marks.clearSelection();
    };
    const onMouseDown = (event: MouseEvent) => {
      // Keeps the browser's autoscroll off the middle button.
      if (event.button === 1) event.preventDefault();
    };
    const onBoxKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !box?.targets || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      event.stopPropagation();
      endBox();
    };
    const setSpace = (down: boolean) => {
      spaceDown = down;
      surface.classList.toggle("zwp-map__surface--pan", down);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " ") setSpace(false);
    };
    const onBlur = () => setSpace(false);
    const onClickCapture = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      event.stopPropagation();
      event.preventDefault();
    };
    // Safari's non-standard GestureEvent: on iOS it would zoom the whole page, and on a Mac or iPad trackpad it
    // is the only pinch signal. Touch pinches on the surface are handled above; any other pinch zooms here.
    const onGesture = (event: Event) => {
      event.preventDefault();
      const { scale, clientX, clientY } = event as Event & { scale: number; clientX: number; clientY: number };
      if (event.type === "gestureend") gestureScale = null;
      else if (event.type === "gesturestart") gestureScale = scale;
      else if (gestureScale !== null && scale > 0 && gestureScale > 0) {
        if (pointers.size === 0) {
          const rect = surface.getBoundingClientRect();
          zoomBy(scale / gestureScale, clientX - rect.x, clientY - rect.y);
        }
        gestureScale = scale;
      }
    };
    surface.addEventListener("pointerdown", onPointerDown);
    surface.addEventListener("pointermove", onPointerMove);
    surface.addEventListener("pointerup", onPointerEnd);
    surface.addEventListener("pointercancel", onPointerEnd);
    surface.addEventListener("lostpointercapture", onLostCapture);
    surface.addEventListener("click", onClickCapture, true);
    surface.addEventListener("click", onClick);
    surface.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onBoxKey, true);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    root.addEventListener("gesturestart", onGesture);
    root.addEventListener("gesturechange", onGesture);
    root.addEventListener("gestureend", onGesture);

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
      if (event.key === "+" || event.key === "=") zoomBy(1.2);
      else if (event.key === "-") zoomBy(1 / 1.2);
      else if (event.key === "0") fit();
      else if (event.key === " " && marks.boxTool.value && !(event.target as Element).closest("button, a, [role]")) {
        event.preventDefault();
        setSpace(true);
      } else if (event.target === surface && event.key.startsWith("Arrow")) {
        event.preventDefault();
        const c = cam;
        const dx = event.key === "ArrowRight" ? -KEY_PAN : event.key === "ArrowLeft" ? KEY_PAN : 0;
        const dy = event.key === "ArrowDown" ? -KEY_PAN : event.key === "ArrowUp" ? KEY_PAN : 0;
        setCamera({ ...c, x: c.x + dx, y: c.y + dy });
      }
    };
    document.addEventListener("keydown", onKey);

    return () => {
      fonts?.removeEventListener("loadingdone", bumpFonts);
      observer.disconnect();
      surface.removeEventListener("wheel", onWheel);
      surface.removeEventListener("pointerdown", onPointerDown);
      surface.removeEventListener("pointermove", onPointerMove);
      surface.removeEventListener("pointerup", onPointerEnd);
      surface.removeEventListener("pointercancel", onPointerEnd);
      surface.removeEventListener("lostpointercapture", onLostCapture);
      surface.removeEventListener("click", onClickCapture, true);
      surface.removeEventListener("click", onClick);
      surface.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onBoxKey, true);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      endBox();
      root.removeEventListener("gesturestart", onGesture);
      root.removeEventListener("gesturechange", onGesture);
      root.removeEventListener("gestureend", onGesture);
      document.removeEventListener("keydown", onKey);
    };
  });

  const mapClass = computed(() => "zwp-map" + (marks.boxTool.value ? " zwp-map--box" : ""));
  const worldClass = computed(
    () =>
      "zwp-map__world zwp-map__world--" +
      map.orientation.value +
      " zwp-map__world--width-" +
      map.view.value.mode +
      (geometry.value?.single ? " zwp-map__world--single" : ""),
  );
  const worldStyle = computed(() => {
    const c = camera.value;
    return { transform: `translate(${c.x}px, ${c.y}px) scale(${c.scale})`, "--zwp-map-node-width": map.view.value.width + "px" };
  });
  const cameraAttr = computed(() => {
    const c = camera.value;
    return `${Math.round(c.x * 100) / 100},${Math.round(c.y * 100) / 100},${Math.round(c.scale * 10000) / 10000}`;
  });
  const surfaceStyle = computed(() => ({ "background-position": `${camera.value.x}px ${camera.value.y}px` }));
  const svgSize = computed(() => {
    const box = geometry.value?.box ?? { w: 1, h: 1 };
    return { w: String(Math.max(1, box.w)), h: String(Math.max(1, box.h)) };
  });
  const scaleText = computed(() => (camera.value.scale < 0.01 ? "<1" : Math.round(camera.value.scale * 100)) + "%");
  const anyClosed = computed(() => map.closed.value.size > 0);
  const noBranches = computed(() => !branch.root.value.children?.length && !branch.root.value.collections?.length);
  const zoomReset = () => {
    const v = viewport();
    setCamera(zoomCamera(cam, 1, v.cx, v.cy));
  };
  scope.onActivate(() =>
    commandState(store).register(() => {
      const unfoldable = noBranches.value ? "下層のページがありません" : undefined;
      const commands: Command[] = [
        { id: "map.fit", name: "全体を表示", icon: "fullscreen", keywords: "fit all whole map", keys: SHORTCUTS.fitMap, run: fit },
        { id: "map.zoom-in", name: "拡大", icon: "zoom-in", keywords: "zoom in", keys: SHORTCUTS.zoomIn, run: () => zoomBy(1.2) },
        { id: "map.zoom-out", name: "縮小", icon: "zoom-out", keywords: "zoom out", keys: SHORTCUTS.zoomOut, run: () => zoomBy(1 / 1.2) },
        { id: "map.zoom-reset", name: "100%に戻す", icon: "search", keywords: "zoom reset actual size 100", run: zoomReset },
        {
          id: "map.unfold",
          name: "マップをすべて展開",
          icon: "expand-all",
          keywords: "expand unfold open all",
          disabledReason: unfoldable ?? (anyClosed.value ? undefined : "すべて展開しています"),
          run: () => foldAll(true),
        },
        {
          id: "map.fold",
          name: "マップをすべて折りたたむ",
          icon: "collapse-all",
          keywords: "collapse fold close all",
          disabledReason: unfoldable,
          run: () => foldAll(false),
        },
      ];
      if (noCollections.value) return commands;
      const anySpread = allCollections.value.some((id) => map.spread.value.has(id));
      return [
        ...commands,
        {
          id: "map.spread",
          name: "コレクションのページをすべて展開",
          icon: "spread",
          keywords: "spread expand collections all",
          disabledReason: anyGathered.value ? undefined : "すべて展開しています",
          run: () => spreadAll(true),
        },
        {
          id: "map.gather",
          name: "コレクションをすべてまとめる",
          icon: "layers",
          keywords: "gather stack collapse collections all",
          disabledReason: anySpread ? undefined : "すべてまとめています",
          run: () => spreadAll(false),
        },
      ];
    }),
  );

  return (
    <div class={mapClass} ref={rootRef}>
      <div
        class="zwp-map__surface"
        ref={surfaceRef}
        tabindex={0}
        style={surfaceStyle}
        aria-label="サイトマップ。ドラッグ、ホイール、矢印キーで移動。Ctrl+ホイール、ピンチで拡大縮小"
      >
        <div class={worldClass} ref={worldRef} style={worldStyle} data-zwp-camera={cameraAttr}>
          <svg class="zwp-map__links" width={computed(() => svgSize.value.w)} height={computed(() => svgSize.value.h)} aria-hidden="true">
            <For each={links} by={(link) => link.id}>
              {(link) => (
                <path
                  class={computed(
                    () =>
                      "zwp-map__link" +
                      (link.value.hot ? " zwp-map__link--active" : "") +
                      (marks.lit.value ? " zwp-map__link--dim" : "") +
                      (link.value.group ? " zwp-map__link--group" : ""),
                  )}
                  d={computed(() => link.value.d)}
                  data-link-id={link.value.id}
                />
              )}
            </For>
          </svg>
          <For each={entries} by={(entry) => entry.kind + ":" + entry.id}>
            {(item) =>
              item.value.kind === "collection" ? (
                <MapCollectionView ctx={ctx} item={item as ReadonlySignal<VisibleCollection>} />
              ) : (
                <MapNodeView ctx={ctx} item={item as ReadonlySignal<VisiblePage>} />
              )
            }
          </For>
        </div>
      </div>
      <div class="zwp-map__box" ref={boxRef} hidden aria-hidden="true" />
      <div class="zwp-map__tally" ref={tallyRef} hidden aria-hidden="true" />
      <MapToolbar
        store={store}
        map={map}
        anyClosed={anyClosed}
        noBranches={noBranches}
        onFoldAll={foldAll}
        anyGathered={anyGathered}
        noCollections={noCollections}
        onSpreadAll={spreadAll}
        onToggleBox={(event) => {
          marks.boxTool.value = !marks.boxTool.value;
          // After a pointer click the map takes focus, so Space pans instead of pressing the button again.
          if (event.detail) surfaceRef.current?.focus({ preventScroll: true });
        }}
      />
      <BulkBar store={store} />
      <MapScope store={store} onClear={() => surfaceRef.current?.focus({ preventScroll: true })} />
      <Minimap ctx={ctx} camera={camera} stage={stage} onJump={(point) => setCamera(centerOn(cam, point, viewport()))} />
      <div class="zwp-map__float zwp-zoom" role="group" aria-label="拡大縮小">
        <button
          type="button"
          class="zwp-icon-button"
          data-zwp-tip="縮小"
          data-zwp-tip-keys={SHORTCUTS.zoomOut}
          aria-keyshortcuts={SHORTCUTS.zoomOut}
          aria-label="縮小"
          on:click={() => zoomBy(1 / 1.2)}
        >
          <Glyph store={store} name="minus" class="zwp-zoom__step" />
        </button>
        <button type="button" class="zwp-zoom__scale" data-zwp-tip="100%に戻す" on:click={zoomReset}>
          {scaleText}
        </button>
        <button
          type="button"
          class="zwp-icon-button"
          data-zwp-tip="拡大"
          data-zwp-tip-keys={SHORTCUTS.zoomIn}
          aria-keyshortcuts="Plus"
          aria-label="拡大"
          on:click={() => zoomBy(1.2)}
        >
          <Glyph store={store} name="plus" class="zwp-zoom__step" />
        </button>
        <i class="zwp-sep" />
        <button
          type="button"
          class="zwp-icon-button"
          data-zwp-tip="全体を表示"
          data-zwp-tip-keys={SHORTCUTS.fitMap}
          aria-keyshortcuts={SHORTCUTS.fitMap}
          aria-label="全体を表示"
          on:click={fit}
        >
          <Glyph store={store} name="fullscreen" />
        </button>
      </div>
    </div>
  );
}
