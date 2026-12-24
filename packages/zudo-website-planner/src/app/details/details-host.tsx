import { commandState } from "../commands/command-state.js";
import { batch, computed, getScope, signal } from "@takazudo/zfb/zudo-react";
import { marksState } from "../marks/marks-state.js";
import type { DockMode, PlannerStore } from "../state/store.js";
import { readStored, writeStored } from "../state/storage.js";
import { Glyph } from "../ui/glyph.js";
import { detailsState } from "./details-state.js";
import { FieldManager } from "./field-manager.js";
import { clamp, floatingBounds, parkedSide, recallPosition, restoredPosition } from "./float-geometry.js";
import { IconPicker } from "./icon-picker.js";
import { PageDetails } from "./page-details.js";
import {
  BOTTOM_MIN,
  DOCK_LABELS,
  DOCK_MODES,
  DOCK_SHORTCUTS,
  FLOAT_DEFAULT_OFFSET,
  FLOAT_MIN_H,
  FLOAT_MIN_W,
  nextDock,
  normalizeLayout,
  PANEL_STORAGE_KEY,
  RIGHT_MIN,
  type PanelLayout,
} from "./panel-layout.js";

const NARROW_QUERY = "(max-width: 960px)";
/** Recall balloon size and its gap from the screen edge (46px circle, 12px). */
const RECALL_SIZE = 46;
const RECALL_GAP = 12;
const DOCK_GLYPHS: Record<DockMode, string> = { float: "copy", right: "panel-right", bottom: "panel-right", minimized: "minus" };
const dockKeys = (index: number) => "Alt+" + (index + 1);
const RESIZE_DIRS = ["n", "e", "s", "w", "ne", "nw", "sw", "se"] as const;

interface Viewport {
  vw: number;
  vh: number;
  /** Top of the main area (below the header). */
  top: number;
  /** Height of the main area. */
  mainH: number;
  /** Width the left panel occupies. */
  leftW: number;
}

/** Window-level pointer tracking, so a drag continues even if its handle disappears. */
function trackPointer(start: PointerEvent, move: (event: PointerEvent) => void, end: (cancelled: boolean) => void): void {
  const id = start.pointerId;
  const onMove = (event: PointerEvent) => {
    if (event.pointerId === id) move(event);
  };
  const finish = (cancelled: boolean) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    document.documentElement.removeAttribute("data-zwp-dragging");
    end(cancelled);
  };
  const onUp = (event: PointerEvent) => {
    if (event.pointerId === id) finish(false);
  };
  const onCancel = (event: PointerEvent) => {
    if (event.pointerId === id) finish(true);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    finish(true);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
  document.documentElement.setAttribute("data-zwp-dragging", "");
}

/** Page details panel: right/bottom dock, floating window, minimized bar, and narrow-screen drawer. */
export function DetailsHost(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const panel: { current: HTMLElement | null } = { current: null };
  const layout = signal<PanelLayout>(normalizeLayout(undefined));
  const viewport = signal<Viewport>({ vw: 1440, vh: 900, top: 62, mainH: 838, leftW: 0 });
  const narrow = signal(false);
  const loaded = signal(false);
  const dragging = signal(false);
  let ignoreRecallClick = false;

  const mode = computed<DockMode | "drawer">(() => (narrow.value ? "drawer" : store.dock.value));
  const floatGeom = computed(() => {
    const { vw, vh, top } = viewport.value;
    const f = layout.value.float;
    const maxH = Math.max(0, vh - top - 16);
    const w = clamp(f.w, FLOAT_MIN_W, vw - 16);
    const h = clamp(f.h, Math.min(FLOAT_MIN_H, maxH), maxH);
    const b = floatingBounds(f.x ?? vw - w - FLOAT_DEFAULT_OFFSET, f.y, w, h, vw, vh);
    return { w, h, b, vw, vh, top };
  });
  const parked = computed(() => {
    if (mode.value !== "float" || !store.rightOpen.value) return null;
    const { b, w, h, vw, vh } = floatGeom.value;
    return parkedSide(b, w, h, vw, vh);
  });
  const recall = computed(() => {
    const side = parked.value;
    if (!side) return null;
    const { b, w, h, vw, vh } = floatGeom.value;
    return { side, ...recallPosition(b, side, w, h, vw, vh, RECALL_SIZE, RECALL_SIZE, RECALL_GAP) };
  });
  const rightMax = computed(() => Math.max(RIGHT_MIN, viewport.value.vw - viewport.value.leftW - 410));
  const rightWidth = computed(() => {
    const r = layout.value.right;
    return r === null ? null : clamp(r, RIGHT_MIN, rightMax.value);
  });
  const bottomRange = computed(() => {
    const { mainH } = viewport.value;
    return { min: Math.min(200, mainH * 0.5), max: Math.max(mainH * 0.5, mainH - 220) };
  });
  const bottomHeight = computed(() => clamp(layout.value.bottom, bottomRange.value.min, bottomRange.value.max));
  /** Rendered panel width. Until the user chooses one, only the style sheet knows it. */
  const panelWidth = signal(RIGHT_MIN);
  /** What the resize handle tells assistive technology, in whole pixels. */
  const grip = computed(() => {
    const [now, min, max] =
      mode.value === "bottom"
        ? [bottomHeight.value, bottomRange.value.min, bottomRange.value.max]
        : [rightWidth.value ?? clamp(panelWidth.value, RIGHT_MIN, rightMax.value), RIGHT_MIN, rightMax.value];
    return { now: Math.round(now), min: Math.round(min), max: Math.round(max) };
  });
  const panelStyle = computed(() => {
    switch (mode.value) {
      case "float": {
        const { b, w, h } = floatGeom.value;
        return `left:${b.x}px;top:${b.y}px;width:${w}px;height:${h}px`;
      }
      case "minimized":
        return `top:${viewport.value.top + 16}px`;
      case "right":
        return rightWidth.value === null ? "" : `width:${rightWidth.value}px`;
      case "bottom":
        return `height:${bottomHeight.value}px`;
      default:
        return "";
    }
  });

  const several = computed(() => store.selection.value.size > 1);
  const title = computed(() =>
    several.value
      ? marksState(store).countText(store.selection.value) + "を選択中"
      : mode.value === "minimized"
        ? (store.index.value.get(store.selectedId.value)?.node.title ??
          store.collections.value.get(store.selectedId.value)?.collection.title ??
          "ページ詳細")
        : "ページ詳細",
  );
  const hidden = computed(() => !store.rightOpen.value);
  const role = computed(() => (mode.value === "float" ? "dialog" : null));
  const backdropHidden = computed(() => !(narrow.value && store.rightOpen.value));

  const measure = () => {
    const main = panel.current?.parentElement;
    const rect = main?.getBoundingClientRect();
    const left = document.getElementById("zwp-left");
    viewport.value = {
      vw: document.documentElement.clientWidth,
      vh: document.documentElement.clientHeight,
      top: rect ? rect.top : 62,
      mainH: rect ? rect.height : document.documentElement.clientHeight - 62,
      leftW: left && !left.hidden ? left.getBoundingClientRect().width : 0,
    };
  };
  const persist = () => {
    if (loaded.value) writeStored(PANEL_STORAGE_KEY, { ...layout.value, mode: store.dock.value });
  };
  const setFloat = (patch: Partial<PanelLayout["float"]>) => {
    layout.value = { ...layout.value, float: { ...layout.value.float, ...patch } };
  };

  const restore = (focus: boolean) => {
    const { b, w, h, vw, vh, top } = floatGeom.value;
    const pos = restoredPosition(b.x, b.y, w, h, vw, vh, top);
    batch(() => {
      store.rightOpen.value = true;
      setFloat(pos);
    });
    persist();
    if (focus) queueMicrotask(() => panel.current?.querySelector<HTMLElement>('[data-dock-mode="float"]')?.focus({ preventScroll: true }));
  };

  const setDock = (requested: DockMode) => {
    if (narrow.value) return;
    const action = nextDock({ ...layout.value, mode: store.dock.value }, requested, store.rightOpen.value);
    if (action.kind === "restore") {
      restore(true);
      return;
    }
    batch(() => {
      layout.value = { ...action.layout, mode: action.layout.mode };
      store.dock.value = action.layout.mode;
      store.rightOpen.value = true;
    });
    persist();
  };

  // Moving the floating window by its header or the recall balloon.
  const startMove = (event: PointerEvent, fromRecall: boolean) => {
    if (event.button !== 0 || mode.value !== "float") return;
    if (!fromRecall && (event.target as Element).closest("button")) return;
    event.preventDefault();
    const { b, w, h } = floatGeom.value;
    const before = layout.value.float;
    const origin = { x: event.clientX, y: event.clientY, px: b.x, py: b.y };
    let moved = false;
    ignoreRecallClick = false;
    dragging.value = true;
    trackPointer(
      event,
      (e) => {
        const dx = e.clientX - origin.x;
        const dy = e.clientY - origin.y;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        moved = true;
        const { vw, vh } = viewport.value;
        let x = origin.px + dx;
        let y = origin.py + dy;
        // At the physical screen edge the pointer cannot travel farther: park the window there.
        if (dx < -5 && e.clientX <= 4) x = -w;
        if (dx > 5 && e.clientX >= vw - 4) x = vw;
        if (dy < -5 && e.clientY <= 4) y = -h;
        if (dy > 5 && e.clientY >= vh - 4) y = vh;
        const pos = floatingBounds(x, y, w, h, vw, vh);
        setFloat({ x: pos.x, y: pos.y });
      },
      (cancelled) => {
        dragging.value = false;
        if (cancelled) layout.value = { ...layout.value, float: before };
        ignoreRecallClick = fromRecall && moved && !cancelled;
        persist();
      },
    );
  };

  const startResize = (event: PointerEvent, dir: string) => {
    if (event.button !== 0 || mode.value !== "float") return;
    event.preventDefault();
    event.stopPropagation();
    const { b, w, h } = floatGeom.value;
    const before = layout.value.float;
    const origin = { x: event.clientX, y: event.clientY };
    dragging.value = true;
    trackPointer(
      event,
      (e) => {
        const dx = e.clientX - origin.x;
        const dy = e.clientY - origin.y;
        const { vw, vh, top } = viewport.value;
        const maxW = vw - 16;
        const maxH = vh - top - 16;
        const nw = clamp(w + (dir.includes("w") ? -dx : dir.includes("e") ? dx : 0), FLOAT_MIN_W, maxW);
        const nh = clamp(h + (dir.includes("n") ? -dy : dir.includes("s") ? dy : 0), Math.min(FLOAT_MIN_H, maxH), maxH);
        setFloat({ w: nw, h: nh, x: dir.includes("w") ? b.x + w - nw : b.x, y: dir.includes("n") ? b.y + h - nh : b.y });
      },
      (cancelled) => {
        dragging.value = false;
        if (cancelled) layout.value = { ...layout.value, float: before };
        persist();
      },
    );
  };

  const dockSize = (delta: number) => {
    if (mode.value === "bottom") {
      layout.value = { ...layout.value, bottom: clamp(bottomHeight.value + delta, BOTTOM_MIN, viewport.value.mainH - 140) };
    } else {
      const current = panel.current?.getBoundingClientRect().width ?? RIGHT_MIN;
      layout.value = { ...layout.value, right: clamp(current + delta, RIGHT_MIN, rightMax.value) };
    }
  };
  const startGrip = (event: PointerEvent) => {
    if (event.button !== 0 || (mode.value !== "right" && mode.value !== "bottom")) return;
    event.preventDefault();
    const rect = panel.current!.getBoundingClientRect();
    const before = { right: layout.value.right, bottom: layout.value.bottom };
    const origin = { x: event.clientX, y: event.clientY, w: rect.width, h: rect.height };
    dragging.value = true;
    trackPointer(
      event,
      (e) => {
        if (mode.value === "bottom") {
          layout.value = { ...layout.value, bottom: clamp(origin.h + origin.y - e.clientY, BOTTOM_MIN, viewport.value.mainH - 140) };
        } else {
          layout.value = {
            ...layout.value,
            right: clamp(origin.w + origin.x - e.clientX, RIGHT_MIN, rightMax.value),
          };
        }
      },
      (cancelled) => {
        dragging.value = false;
        if (cancelled) layout.value = { ...layout.value, ...before };
        persist();
      },
    );
  };
  const onGripKey = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 64 : 16;
    const grow: Record<string, number> =
      mode.value === "bottom" ? { ArrowUp: step, ArrowDown: -step } : { ArrowLeft: step, ArrowRight: -step };
    const delta = grow[event.key];
    if (delta === undefined) return;
    event.preventDefault();
    dockSize(delta);
    persist();
  };

  scope.onActivate(() => {
    const stored = readStored(PANEL_STORAGE_KEY);
    const initial = normalizeLayout(stored);
    const media = window.matchMedia(NARROW_QUERY);
    batch(() => {
      layout.value = initial;
      store.dock.value = initial.mode;
      narrow.value = media.matches;
      if (media.matches) store.rightOpen.value = false;
    });
    loaded.value = true;
    measure();

    const onMedia = () => {
      batch(() => {
        narrow.value = media.matches;
        store.rightOpen.value = !media.matches;
      });
      requestAnimationFrame(measure);
    };
    media.addEventListener("change", onMedia);
    const onResize = () => requestAnimationFrame(measure);
    window.addEventListener("resize", onResize);
    const observer = new ResizeObserver(onResize);
    const main = panel.current?.parentElement;
    if (main) observer.observe(main);
    const left = document.getElementById("zwp-left");
    if (left) observer.observe(left);
    const widthObserver = new ResizeObserver(() => {
      if (mode.value === "right" && panel.current) panelWidth.value = panel.current.getBoundingClientRect().width;
    });
    if (panel.current) widthObserver.observe(panel.current);

    const onKeydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === "Escape" && narrow.value && store.rightOpen.value && !document.querySelector("dialog[open]")) {
        const target = event.target as Element | null;
        if (target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
        event.preventDefault();
        store.rightOpen.value = false;
        return;
      }
      if (narrow.value || document.querySelector("dialog[open]") || !event.altKey || event.ctrlKey || event.metaKey) return;
      const match = /^Digit([1-4])$/.exec(event.code);
      if (!match) return;
      event.preventDefault();
      setDock(DOCK_SHORTCUTS[Number(match[1]) - 1]);
    };
    document.addEventListener("keydown", onKeydown);
    return () => {
      media.removeEventListener("change", onMedia);
      window.removeEventListener("resize", onResize);
      observer.disconnect();
      widthObserver.disconnect();
      document.removeEventListener("keydown", onKeydown);
    };
  });

  scope.onActivate(() =>
    commandState(store).register(() =>
      DOCK_SHORTCUTS.map((dock, index) => ({
        id: `view.dock-${dock}` as const,
        name: "ページ詳細: " + DOCK_LABELS[dock],
        icon: DOCK_GLYPHS[dock],
        keywords: "details panel dock position 詳細の位置 " + dock,
        keys: dockKeys(index),
        disabledReason: narrow.value ? "画面が狭いときは使えません" : undefined,
        run: () => setDock(dock),
      })),
    ),
  );

  // Reopening a floating window always brings it back into view.
  let wasOpen = store.rightOpen.value;
  scope.effect(() => {
    const open = store.rightOpen.value;
    if (open && !wasOpen && loaded.value && store.dock.value === "float" && !narrow.value) queueMicrotask(() => restore(false));
    wasOpen = open;
  });
  // Choosing a page expands a minimized panel; on narrow screens it opens the drawer.
  let lastSelection = store.selectedId.value;
  scope.effect(() => {
    const id = store.selectedId.value;
    if (id === lastSelection) return;
    lastSelection = id;
    queueMicrotask(() => {
      // The drawer would cover the map and the bulk bar while nodes are being picked.
      if (narrow.value && (store.selection.value.size > 1 || marksState(store).boxTool.value)) return;
      if (narrow.value) store.rightOpen.value = true;
      else if (store.dock.value === "minimized" && store.rightOpen.value) setDock(layout.value.last);
    });
  });
  // Dialogs belong to one project.
  scope.effect(() => {
    void store.activeFile.value;
    const state = detailsState(store);
    state.iconPicker.value = 0;
    state.fieldManager.value = 0;
  });
  // The recall balloon renders inside the parked window's overlay; keep focus reachable.
  scope.effect(() => {
    if (!recall.value) return;
    const active = document.activeElement;
    if (active && panel.current?.querySelector(".zwp-details__frame")?.contains(active))
      queueMicrotask(() => panel.current?.querySelector<HTMLElement>("[data-zwp-recall]")?.focus({ preventScroll: true }));
  });

  const dockButtons = DOCK_MODES.map((m) => {
    const pressed = computed(() => (store.dock.value === m ? "true" : "false"));
    const shortcut = dockKeys(DOCK_SHORTCUTS.indexOf(m));
    return (
      <button
        type="button"
        class={"zwp-icon-button zwp-details__dock zwp-details__dock--" + m}
        data-dock-mode={m}
        aria-label={DOCK_LABELS[m]}
        data-zwp-tip={DOCK_LABELS[m]}
        data-zwp-tip-keys={shortcut}
        aria-pressed={pressed}
        aria-keyshortcuts={shortcut}
        on:click={() => setDock(m)}
      >
        <Glyph store={store} name={DOCK_GLYPHS[m]} />
      </button>
    );
  });

  const recallHidden = computed(() => !recall.value);
  const recallStyle = computed(() => (recall.value ? `left:${recall.value.x}px;top:${recall.value.y}px` : ""));
  const recallSide = computed(() => recall.value?.side ?? "");

  return (
    <>
      <div
        class="zwp-details-backdrop"
        hidden={backdropHidden}
        on:click={() => {
          store.rightOpen.value = false;
        }}
      />
      <aside
        id="zwp-details"
        ref={panel}
        class="zwp-details"
        aria-label="ページ詳細"
        role={role}
        hidden={hidden}
        data-zwp-dock={mode}
        data-zwp-parked={computed(() => (recall.value ? "true" : "false"))}
        data-zwp-dragging={computed(() => (dragging.value ? "true" : "false"))}
        style={panelStyle}
      >
        <div class="zwp-details__frame">
          <div
            class="zwp-details__head"
            on:pointerdown={(event) => startMove(event, false)}
            on:click={(event) => {
              if (store.dock.value === "minimized" && !narrow.value && !(event.target as Element).closest("button"))
                setDock(layout.value.last);
            }}
            on:dblclick={(event) => {
              if (narrow.value || (event.target as Element).closest("button")) return;
              setDock(store.dock.value === "float" ? "right" : "float");
            }}
          >
            <span class="zwp-details__handle" aria-hidden="true">
              <Glyph store={store} name="grip" />
            </span>
            {/* With several pages selected no page title follows, so this text is the main heading. */}
            <strong
              class="zwp-details__title-text"
              role={computed(() => (several.value ? "heading" : null))}
              aria-level={computed(() => (several.value ? 1 : null))}
            >
              {title}
            </strong>
            <div class="zwp-details__docks" role="group" aria-label="ページ詳細の表示位置">
              {dockButtons}
            </div>
            <button
              type="button"
              class="zwp-icon-button zwp-details__close"
              aria-label="詳細を閉じる"
              data-zwp-tip="詳細を閉じる"
              aria-controls="zwp-details"
              on:click={() => {
                store.rightOpen.value = false;
              }}
            >
              <Glyph store={store} name="close" />
            </button>
          </div>
          <div class="zwp-details__scroll">
            <PageDetails store={store} />
          </div>
          <div
            class="zwp-details__grip"
            role="separator"
            tabindex={0}
            aria-label="ページ詳細の大きさを変更"
            aria-orientation={computed(() => (mode.value === "bottom" ? "horizontal" : "vertical"))}
            aria-valuenow={computed(() => grip.value.now)}
            aria-valuemin={computed(() => grip.value.min)}
            aria-valuemax={computed(() => grip.value.max)}
            on:pointerdown={startGrip}
            on:keydown={onGripKey}
          />
          <div class="zwp-details__resizers" aria-hidden="true">
            {RESIZE_DIRS.map((dir) => (
              <i
                class={"zwp-details__resize zwp-details__resize--" + dir}
                data-resize={dir}
                on:pointerdown={(event) => startResize(event, dir)}
              />
            ))}
          </div>
        </div>
        <button
          type="button"
          class="zwp-recall"
          data-zwp-recall
          data-side={recallSide}
          hidden={recallHidden}
          style={recallStyle}
          data-zwp-tip="ページ詳細を画面内に戻す。ドラッグで移動"
          aria-label="ページ詳細を画面内に戻す"
          aria-controls="zwp-details"
          on:pointerdown={(event) => startMove(event, true)}
          on:click={(event) => {
            if (ignoreRecallClick && event.detail) {
              ignoreRecallClick = false;
              return;
            }
            restore(true);
          }}
        >
          <Glyph store={store} name="window" />
        </button>
      </aside>
      <IconPicker store={store} />
      <FieldManager store={store} />
    </>
  );
}
