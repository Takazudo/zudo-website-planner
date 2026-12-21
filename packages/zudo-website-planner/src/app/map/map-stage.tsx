import { computed, For, getScope, Show, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { NodeIcon } from "../icons/node-icon.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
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
  type Size,
} from "./layout.js";
import { ExtraGlyph } from "./map-glyphs.js";
import { MapToolbar } from "./map-toolbar.js";
import {
  branchIds,
  collectionIds,
  mapState,
  nodeName,
  relativePath,
  spreadColumns,
  SPREAD_MEMBER_LIMIT,
  visibleMap,
  type MapState,
  type VisibleCollection,
  type VisiblePage,
} from "./map-state.js";
import { CollectionStackGlyph, formatCount } from "../collections/collection-glyph.js";

const NARROW_SCREEN = 650;
const COMPACT_SCREEN = "(max-width: 960px)";
const DRAG_THRESHOLD = 4;
const KEY_PAN = 50;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"));

interface MapContext {
  store: PlannerStore;
  map: MapState;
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
  const accessibleName = computed(() => {
    const c = item.value.collection;
    const title = name.value === c.title ? c.title : name.value + "（" + c.title + "）";
    return title + "、コレクション、" + countText.value;
  });
  const open = computed(() => item.value.open && count.value > 0);
  const gathered = computed(() => !open.value);
  const holds = computed(() => ctx.focus.value === id && store.selectedId.value !== id);
  const chosen = computed(() => store.selectedId.value === id);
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
      (ctx.hot.value.has(id) ? " zwp-node--path" : ""),
  );
  const style = computed(() => {
    const p = placed.value;
    return p ? { left: p.x + "px", top: p.y + "px" } : { visibility: "hidden" };
  });
  const title = computed(() => item.value.collection.title + "  " + countText.value);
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
        title={title}
        aria-label={accessibleName}
        aria-pressed={pressed}
        on:click={() => store.select(id)}
      >
        <CollectionStackGlyph class="zwp-node__icon zwp-node__stack-icon" />
        <span class="zwp-node__copy">
          <span class="zwp-node__label">{name}</span>
          <span class="zwp-node__count">{countText}</span>
        </span>
      </button>
      <Show when={open}>
        {() => (
          <div class="zwp-spread" style={gridStyle} role="group" aria-label={countText}>
            <For each={members} by={(page) => page.id}>
              {(page) => {
                const memberId = page.value.id;
                const active = computed(() => store.selectedId.value === memberId);
                return (
                  <button
                    type="button"
                    class={computed(() => "zwp-spread__page" + (active.value ? " zwp-spread__page--chosen" : ""))}
                    data-member-id={memberId}
                    title={computed(() => page.value.title + "  " + page.value.path)}
                    aria-pressed={computed(() => (active.value ? "true" : "false"))}
                    on:click={() => store.select(memberId)}
                  >
                    <span class="zwp-spread__label">{computed(() => nodeName(page.value, map.view.value.full))}</span>
                    <span class="zwp-spread__path" hidden={hidePath}>
                      {computed(() => relativePath(page.value.path, false))}
                    </span>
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
            title={toggleLabel}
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
  const title = computed(() => item.value.node.title + "  " + item.value.node.path);
  const accessibleName = computed(() => {
    const node = item.value.node;
    return name.value === node.title ? node.title : name.value + "（" + node.title + "）";
  });
  const path = computed(() => relativePath(item.value.node.path, isRoot.value));
  const hidePath = computed(() => !map.view.value.paths);
  const chosen = computed(() => store.selectedId.value === id);
  const pressed = computed(() => (chosen.value ? "true" : "false"));
  const placed = computed(() => ctx.geometry.value?.nodes.get(id));
  const className = computed(
    () =>
      "zwp-node" +
      (isRoot.value ? " zwp-node--root" : "") +
      (chosen.value ? " zwp-node--chosen" : "") +
      (placed.value?.stack ? " zwp-node--stack" : "") +
      (ctx.hot.value.has(id) ? " zwp-node--path" : ""),
  );
  const style = computed(() => {
    const p = placed.value;
    return p ? { left: p.x + "px", top: p.y + "px" } : { visibility: "hidden" };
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
        title={title}
        aria-label={accessibleName}
        aria-pressed={pressed}
        on:click={() => store.select(id)}
      >
        <For each={icon} by={(entry) => entry.icon}>
          {(entry) => <NodeIcon store={store} id={entry.value.icon || undefined} class="zwp-node__icon" />}
        </For>
        <span class="zwp-node__copy">
          <span class="zwp-node__label">{name}</span>
          <span class="zwp-node__path" hidden={hidePath}>
            {path}
          </span>
        </span>
      </button>
      <Show when={branch}>
        {() => (
          <button
            type="button"
            class="zwp-node__toggle"
            aria-expanded={expanded}
            aria-label={toggleLabel}
            title={toggleLabel}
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
      title="クリックして移動"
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
            const cls = computed(
              () =>
                "zwp-minimap__node" +
                (node.value.parentId === null ? " zwp-minimap__node--root" : "") +
                (ctx.focus.value === node.value.id &&
                (ctx.store.selectedId.value === node.value.id || !ctx.map.spread.value.has(node.value.id))
                  ? " zwp-minimap__node--chosen"
                  : "") +
                (ctx.store.collections.value.has(node.value.id) ? " zwp-minimap__node--collection" : ""),
            );
            return (
              <rect
                class={cls}
                x={computed(() => String(node.value.x))}
                y={computed(() => String(node.value.y))}
                width={computed(() => String(node.value.w))}
                height={computed(() => String(node.value.h))}
                rx="7"
              />
            );
          }}
        </For>
        <rect class="zwp-minimap__view" x={vx} y={vy} width={vw} height={vh} rx="16" />
      </svg>
    </div>
  );
}

/** Sitemap canvas: tree layout, connectors, pan and zoom, minimap and display settings. */
export function MapStage(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const map = mapState(store);
  const rootRef: { current: HTMLDivElement | null } = { current: null };
  const surfaceRef: { current: HTMLDivElement | null } = { current: null };
  const worldRef: { current: HTMLDivElement | null } = { current: null };

  const visible = computed(() => visibleMap(store.project.value.root, map.closed.value, map.spread.value));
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
  let lastFile = "";
  let lastOrientation = "";
  let pendingReveal: string | null = null;
  let anchorId: string | null = null;
  // Set when the details panel leaves a docked mode: the canvas it uncovers keeps the current camera (R07).
  let undocking = false;
  let spreadAnchor: string | null = null;

  const viewport = () => {
    const el = rootRef.current;
    const w = el?.clientWidth || stageNow.w;
    const h = el?.clientHeight || stageNow.h;
    return viewportFor(w, h, globalThis.matchMedia?.(COMPACT_SCREEN).matches ?? false);
  };
  const setCamera = (next: Camera, byUser = true) => {
    if (byUser) map.autoFit = false;
    writeCamera(next);
  };
  const fit = () => {
    if (!current) return;
    map.autoFit = true;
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
  const hot = computed(() => {
    const g = geometry.value;
    return g ? activePath(g, focus.value) : new Set<string>();
  });
  const links = computed(() => {
    const g = geometry.value;
    if (!g) return [];
    const path = hot.value;
    const selected = focus.value;
    const groups = store.collections.value;
    // The root-to-selection path and the selection's own children; active links draw last, on top.
    // Links to collections are dashed: they group pages, they are not a page-to-page hierarchy.
    return g.connectors
      .map((c) => ({ ...c, hot: path.has(c.id) || c.parentId === selected, group: groups.has(c.id) }))
      .sort((a, b) => Number(a.hot) - Number(b.hot));
  });

  const fold = (id: string) => {
    const closed = new Set(map.closed.value);
    if (closed.has(id)) closed.delete(id);
    else closed.add(id);
    anchorId = id;
    map.setClosed(closed);
    const ancestry = (store.index.value.get(store.selectedId.value) ?? store.collections.value.get(store.selectedId.value))?.ancestry ?? [];
    if (ancestry.slice(0, -1).some((a) => closed.has(a))) store.select(id);
  };
  const foldAll = (open: boolean) => {
    const root = store.project.value.root;
    let closed = new Set(open ? [] : branchIds(root));
    if (!open && closed.size === 0 && (root.children?.length || root.collections?.length)) closed = new Set([root.id]);
    map.setClosed(closed);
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
  const allCollections = computed(() => collectionIds(store.project.value.root));
  const anyGathered = computed(() => allCollections.value.some((id) => !map.spread.value.has(id)));
  const noCollections = computed(() => allCollections.value.length === 0);
  const spreadAll = (open: boolean) => map.setSpread(new Set(open ? allCollections.value : []));
  const ctx: MapContext = { store, map, geometry, hot, focus, fold, spread, narrow };

  scope.effect(() => {
    map.ensure(store.activeFile.value);
  });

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

  // Selection from anywhere: open the map path to it, then reveal it if it is off screen.
  let firstSelection = true;
  scope.effect(() => {
    const id = focus.value;
    if (id === selectedNow && !firstSelection) return;
    selectedNow = id;
    if (firstSelection) {
      firstSelection = false;
      return;
    }
    const entry = store.index.value.get(id) ?? store.collections.value.get(id);
    if (!entry) return;
    const closed = map.closed.value;
    const blocked = entry.ancestry.slice(0, -1).filter((a) => closed.has(a));
    if (blocked.length) {
      const next = new Set(closed);
      blocked.forEach((a) => next.delete(a));
      pendingReveal = id;
      anchorId = id;
      map.setClosed(next);
    } else reveal(id);
  });

  // Layout: measure the rendered nodes, place them, then settle the camera.
  scope.effect(() => {
    const { tree } = visible.value;
    const view = map.view.value;
    const orientation = map.orientation.value;
    const isNarrow = narrow.value;
    const file = store.activeFile.value;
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
    const reset = file !== lastFile || orientation !== lastOrientation;
    lastFile = file;
    lastOrientation = orientation;
    current = next;
    const v = viewport();
    stageNow = { w: v.w, h: v.h };
    stage.value = stageNow;
    if (reset || map.autoFit || !previous) {
      map.autoFit = true;
      writeCamera(autoCamera(next, v, selectedNow, isNarrow));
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
      if (action.refit && current) writeCamera(autoCamera(current, viewport(), selectedNow, isNarrow));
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
    const onPointerDown = (event: PointerEvent) => {
      if (event.isPrimary || pointers.has(event.pointerId)) {
        // A primary pointer means no other is down: drop entries whose pointerup never reached the surface.
        pointers.clear();
        drag = null;
        pinch = null;
        gestured = false;
      }
      // After a gesture browsers often send no click, so the flag would swallow the next real tap.
      if (pointers.size === 0) suppressClick = false;
      if (pointers.size >= 2) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (pointers.size === 0 && (event.target as Element).closest(".zwp-node__toggle")) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 1) {
        startDrag(event.pointerId, false);
        return;
      }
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
    root.addEventListener("gesturestart", onGesture);
    root.addEventListener("gesturechange", onGesture);
    root.addEventListener("gestureend", onGesture);

    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
      if (event.key === "+" || event.key === "=") zoomBy(1.2);
      else if (event.key === "-") zoomBy(1 / 1.2);
      else if (event.key === "0") fit();
      else if (event.target === surface && event.key.startsWith("Arrow")) {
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
      root.removeEventListener("gesturestart", onGesture);
      root.removeEventListener("gesturechange", onGesture);
      root.removeEventListener("gestureend", onGesture);
      document.removeEventListener("keydown", onKey);
    };
  });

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
  const noBranches = computed(() => !store.project.value.root.children?.length && !store.project.value.root.collections?.length);

  return (
    <div class="zwp-map" ref={rootRef}>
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
      <MapToolbar
        store={store}
        map={map}
        anyClosed={anyClosed}
        noBranches={noBranches}
        onFoldAll={foldAll}
        anyGathered={anyGathered}
        noCollections={noCollections}
        onSpreadAll={spreadAll}
      />
      <Minimap ctx={ctx} camera={camera} stage={stage} onJump={(point) => setCamera(centerOn(cam, point, viewport()))} />
      <div class="zwp-map__float zwp-zoom" role="group" aria-label="拡大縮小">
        <button type="button" class="zwp-icon-button" title="縮小" aria-label="縮小" on:click={() => zoomBy(1 / 1.2)}>
          <Glyph store={store} name="minus" class="zwp-zoom__step" />
        </button>
        <button
          type="button"
          class="zwp-zoom__scale"
          title="100%に戻す"
          on:click={() => {
            const v = viewport();
            setCamera(zoomCamera(cam, 1, v.cx, v.cy));
          }}
        >
          {scaleText}
        </button>
        <button type="button" class="zwp-icon-button" title="拡大" aria-label="拡大" on:click={() => zoomBy(1.2)}>
          <Glyph store={store} name="plus" class="zwp-zoom__step" />
        </button>
        <i class="zwp-sep" />
        <button type="button" class="zwp-icon-button" title="全体を表示" aria-label="全体を表示" on:click={fit}>
          <Glyph store={store} name="fullscreen" />
        </button>
      </div>
    </div>
  );
}
