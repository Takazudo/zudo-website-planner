import { computed, flush, For, getScope, Show, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { projectStats, type PlannerNode } from "../../model/index.js";
import { NodeIcon } from "../icons/node-icon.js";
import { mapState, nodeName, type MapState } from "../map/map-state.js";
import { ExtraGlyph } from "../map/map-glyphs.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { highlight, searchTree, treeBranchIds, treeState, type SearchMatch, type TreeState } from "./tree-state.js";

interface TreeContext {
  store: PlannerStore;
  map: MapState;
  tree: TreeState;
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches("input, textarea, select"));

function ItemIcon(props: { store: PlannerStore; icon: ReadonlySignal<string | undefined> }) {
  const list = computed(() => [{ icon: props.icon.value ?? "" }]);
  return (
    <For each={list} by={(entry) => entry.icon}>
      {(entry) => <NodeIcon store={props.store} id={entry.value.icon || undefined} class="zwp-tree__icon" />}
    </For>
  );
}

function Highlighted(props: { text: string; query: string }) {
  return highlight(props.text, props.query).map((segment) =>
    segment.match ? <mark class="zwp-tree__mark">{segment.text}</mark> : segment.text,
  );
}

function TreeRows(props: { ctx: TreeContext; nodes: ReadonlySignal<readonly PlannerNode[]>; depth: number }) {
  return (
    <For each={props.nodes} by={(node) => node.id}>
      {(item) => <TreeItem ctx={props.ctx} item={item} depth={props.depth} />}
    </For>
  );
}

function TreeItem(props: { ctx: TreeContext; item: ReadonlySignal<PlannerNode>; depth: number }) {
  const { ctx, item, depth } = props;
  const { store, map, tree } = ctx;
  const id = item.value.id;
  const kids = computed(() => item.value.children ?? []);
  const branch = computed(() => kids.value.length > 0);
  const expanded = computed(() => !tree.closed.value.has(id));
  const showKids = computed(() => branch.value && expanded.value);
  const collapsed = computed(() => !expanded.value);
  const active = computed(() => store.selectedId.value === id);
  const rowClass = computed(
    () => "zwp-tree__row" + (branch.value ? " zwp-tree__row--branch" : "") + (active.value ? " zwp-tree__row--active" : ""),
  );
  const current = computed(() => (active.value ? "page" : null));
  const name = computed(() => nodeName(item.value, map.view.value.full));
  const title = computed(() => item.value.title + "  " + item.value.path);
  const count = computed(() => String(kids.value.length));
  const showCount = computed(() => branch.value && depth > 0);
  const expandedAttr = computed(() => (expanded.value ? "true" : "false"));
  const foldLabel = computed(() => item.value.title + "の下層");
  const icon = computed(() => item.value.icon);
  return (
    <>
      <div class={rowClass} data-tree-id={id}>
        <Show when={branch} fallback={() => <span class="zwp-tree__indent" />}>
          {() => (
            <button
              type="button"
              class="zwp-tree__fold"
              tabindex={-1}
              aria-label={foldLabel}
              aria-expanded={expandedAttr}
              on:click={() => tree.toggle(id)}
            >
              <span class="zwp-tree__fold-icon" hidden={collapsed}>
                <Glyph store={store} name="chevron-down" />
              </span>
              <span class="zwp-tree__fold-icon" hidden={expanded}>
                <Glyph store={store} name="chevron-right" />
              </span>
            </button>
          )}
        </Show>
        <button
          type="button"
          class="zwp-tree__entry"
          data-tree-entry={id}
          title={title}
          aria-current={current}
          on:click={() => store.select(id)}
        >
          <ItemIcon store={store} icon={icon} />
          <span class="zwp-ellipsis">{name}</span>
        </button>
        <Show when={showCount}>{() => <span class="zwp-tree__count">{count}</span>}</Show>
      </div>
      <Show when={showKids}>
        {() => (
          <div class="zwp-tree__branch" role="group">
            <TreeRows ctx={ctx} nodes={kids} depth={depth + 1} />
          </div>
        )}
      </Show>
    </>
  );
}

function SearchRow(props: { ctx: TreeContext; match: SearchMatch; query: string }) {
  const { ctx, match, query } = props;
  const { store, map } = ctx;
  const node = match.node;
  const active = computed(() => store.selectedId.value === node.id);
  const rowClass = computed(() => "zwp-tree__row zwp-tree__row--result" + (active.value ? " zwp-tree__row--active" : ""));
  const current = computed(() => (active.value ? "page" : null));
  const name = nodeName(node, map.view.value.full);
  const titleHidden = name === node.title || !match.titleMatch;
  return (
    <div class={rowClass} data-tree-id={node.id}>
      <span class="zwp-tree__indent" />
      <button
        type="button"
        class="zwp-tree__entry"
        data-tree-entry={node.id}
        title={node.title + "  " + node.path}
        aria-current={current}
        on:click={() => store.select(node.id)}
      >
        <NodeIcon store={store} id={node.icon} class="zwp-tree__icon" />
        <span class="zwp-tree__result">
          <span class="zwp-ellipsis">
            <Highlighted text={name} query={query} />
          </span>
          {titleHidden ? null : (
            <span class="zwp-tree__sub zwp-ellipsis">
              <Highlighted text={node.title} query={query} />
            </span>
          )}
          <span class="zwp-tree__sub zwp-tree__sub--path zwp-ellipsis">
            <Highlighted text={node.path} query={query} />
          </span>
        </span>
      </button>
    </div>
  );
}

function SearchResults(props: { ctx: TreeContext }) {
  const { ctx } = props;
  const { store, map } = ctx;
  // Rebuilt per query and name setting; selection updates inside stay live.
  const results = computed(() => [
    {
      key: [store.activeFile.value, store.query.value.trim(), map.view.value.full].join("\u0000"),
      query: store.query.value.trim(),
      project: store.project.value,
    },
  ]);
  return (
    <For each={results} by={(entry) => entry.key}>
      {(entry) => {
        const { query, project } = entry.value;
        const matches = searchTree(project.root, query);
        if (!matches.length) return <p class="zwp-tree__empty">一致するページがありません</p>;
        return matches.map((match) => <SearchRow ctx={ctx} match={match} query={query} />);
      }}
    </For>
  );
}

function focusEntry(list: HTMLElement, from: HTMLElement | null, move: "next" | "prev" | "first" | "last") {
  const entries = [...list.querySelectorAll<HTMLElement>(".zwp-tree__entry")];
  if (!entries.length) return;
  const index = from ? entries.indexOf(from) : -1;
  const target =
    move === "first"
      ? entries[0]
      : move === "last"
        ? entries[entries.length - 1]
        : move === "next"
          ? entries[Math.min(entries.length - 1, index + 1)]
          : entries[Math.max(0, index - 1)];
  target?.focus();
}

/** Site tree: hierarchical rows, search, fold state and counts. */
export function TreePanel(props: { store: PlannerStore }) {
  const { store } = props;
  const scope = getScope();
  const map = mapState(store);
  const tree = treeState(store);
  const ctx: TreeContext = { store, map, tree };
  const listRef: { current: HTMLElement | null } = { current: null };
  const inputRef: { current: HTMLInputElement | null } = { current: null };

  const searching = computed(() => store.query.value.trim() !== "");
  const roots = computed(() => [store.project.value.root]);
  const branches = computed(() => treeBranchIds(store.project.value.root));
  const anyClosed = computed(() => tree.closed.value.size > 0);
  const foldDisabled = computed(() => searching.value || branches.value.length === 0);
  const foldTitle = computed(() => (anyClosed.value ? "ツリーをすべて展開" : "ツリーを折りたたむ"));
  const pageCount = computed(() => projectStats(store.project.value).pages + " ページ");
  const depthCount = computed(() => projectStats(store.project.value).depth + " 階層");

  // Reveal the selection: open its ancestors and scroll its row into view.
  let lastRevealed = "";
  scope.effect(() => {
    const id = store.selectedId.value;
    const entry = store.index.value.get(id);
    if (!entry || id === lastRevealed) return;
    lastRevealed = id;
    const closed = tree.closed.value;
    const blocked = entry.ancestry.slice(0, -1).filter((a) => closed.has(a));
    if (blocked.length) {
      const next = new Set(closed);
      blocked.forEach((a) => next.delete(a));
      tree.setClosed(next);
    }
    void flush().then(() => {
      if (scope.abortSignal.aborted) return;
      listRef.current?.querySelector(`[data-tree-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
    });
  });

  scope.onActivate(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      store.leftOpen.value = true;
      void flush().then(() => inputRef.current?.focus());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const onListKey = (event: KeyboardEvent) => {
    const list = listRef.current;
    const entry = (event.target as HTMLElement).closest<HTMLElement>(".zwp-tree__entry");
    if (!list || !entry) return;
    const row = entry.parentElement!;
    const id = row.dataset.treeId!;
    const hasKids = Boolean(row.querySelector(".zwp-tree__fold"));
    const open = hasKids && !tree.closed.value.has(id);
    switch (event.key) {
      case "ArrowDown":
        focusEntry(list, entry, "next");
        break;
      case "ArrowUp":
        if (list.querySelector(".zwp-tree__entry") === entry && store.query.value) inputRef.current?.focus();
        else focusEntry(list, entry, "prev");
        break;
      case "Home":
        focusEntry(list, null, "first");
        break;
      case "End":
        focusEntry(list, null, "last");
        break;
      case "ArrowRight":
        if (hasKids && !open) tree.toggle(id);
        else if (open) row.nextElementSibling?.querySelector<HTMLElement>(".zwp-tree__entry")?.focus();
        break;
      case "ArrowLeft":
        if (open) tree.toggle(id);
        else row.closest(".zwp-tree__branch")?.previousElementSibling?.querySelector<HTMLElement>(".zwp-tree__entry")?.focus();
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  return (
    <div class="zwp-tree">
      <div class="zwp-tree__head">
        <Glyph store={store} name="sitemap" />
        <strong>サイトツリー</strong>
        <button
          type="button"
          class="zwp-icon-button zwp-tree__fold-all"
          title={foldTitle}
          aria-label={foldTitle}
          disabled={foldDisabled}
          on:click={() => tree.setClosed(new Set(anyClosed.value ? [] : branches.value))}
        >
          <span class="zwp-tree__fold-all-icon" hidden={computed(() => !anyClosed.value)}>
            <ExtraGlyph name="expand-all" />
          </span>
          <span class="zwp-tree__fold-all-icon" hidden={anyClosed}>
            <ExtraGlyph name="collapse-all" />
          </span>
        </button>
      </div>
      <label class="zwp-tree__search">
        <Glyph store={store} name="search" />
        <input
          ref={inputRef}
          type="search"
          class="zwp-tree__query"
          placeholder="名前・URLで検索"
          aria-label="名前・URLで検索"
          aria-controls="zwp-tree-list"
          modelValue={store.query}
          on:keydown={(event) => {
            if (event.isComposing) return;
            if (event.key === "Enter") {
              listRef.current?.querySelector<HTMLElement>(".zwp-tree__entry")?.click();
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              if (listRef.current) focusEntry(listRef.current, null, "first");
            } else if (event.key === "Escape" && store.query.value) {
              event.preventDefault();
              store.query.value = "";
            }
          }}
        />
        <kbd class="zwp-tree__kbd">/</kbd>
      </label>
      <nav class="zwp-tree__list" id="zwp-tree-list" aria-label="ページ一覧" ref={listRef} on:keydown={onListKey}>
        <Show when={searching} fallback={() => <TreeRows ctx={ctx} nodes={roots} depth={0} />}>
          {() => <SearchResults ctx={ctx} />}
        </Show>
      </nav>
      <div class="zwp-tree__foot">
        <Glyph store={store} name="layers" />
        <span>{pageCount}</span>
        <span aria-hidden="true">·</span>
        <span>{depthCount}</span>
      </div>
    </div>
  );
}
