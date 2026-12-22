import { computed, flush, For, getScope, Show, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { projectStats, type CollectionPage, type PlannerCollection, type PlannerNode } from "../../model/index.js";
import { CollectionStackGlyph, formatCount } from "../collections/collection-glyph.js";
import { ProjectNoteButton } from "../editor/project-note.js";
import { NodeIcon } from "../icons/node-icon.js";
import { commandState } from "../commands/command-state.js";
import { SHORTCUTS } from "../ui/shortcuts.js";
import { hasKids, mapState, nodeName, type MapState } from "../map/map-state.js";
import { ExtraGlyph } from "../map/map-glyphs.js";
import type { PlannerStore } from "../state/store.js";
import { marksState, type MarksState } from "../marks/marks-state.js";
import { markNamesSuffix } from "../marks/mark-colors.js";
import { NodeMarkDots } from "../marks/mark-parts.js";
import { Glyph } from "../ui/glyph.js";
import { isTyping } from "../ui/keyboard.js";
import {
  broaderScope,
  highlight,
  scopeRoot,
  SEARCH_RENDER_LIMIT,
  searchTree,
  treeBranchIds,
  treeState,
  type CollectionMatch,
  type PageMatch,
  type TreeState,
} from "./tree-state.js";

interface TreeContext {
  store: PlannerStore;
  map: MapState;
  tree: TreeState;
  marks: MarksState;
  focusScope(id: string): void;
}

/** aria-current of a row: the primary selection is the page shown in details, the others are only selected. */
const currentState = (store: PlannerStore, id: string) =>
  computed(() => (store.selectedId.value === id ? "page" : store.selection.value.has(id) ? "true" : null));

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
  const groups = computed(() => item.value.collections ?? []);
  const branch = computed(() => kids.value.length + groups.value.length > 0);
  const expanded = computed(() => !tree.closed.value.has(id));
  const showKids = computed(() => branch.value && expanded.value);
  const active = computed(() => store.selection.value.has(id));
  const rowClass = computed(
    () => "zwp-tree__row" + (branch.value ? " zwp-tree__row--branch" : "") + (active.value ? " zwp-tree__row--active" : ""),
  );
  const current = currentState(store, id);
  const name = computed(() => nodeName(item.value, map.view.value.full));
  const markNames = computed(() => markNamesSuffix(ctx.marks.marksOf(id)));
  const title = computed(() => item.value.title + "  " + item.value.path + markNames.value);
  const count = computed(() => String(kids.value.length + groups.value.length));
  const showCount = computed(() => branch.value && depth > 0);
  const expandedAttr = computed(() => (expanded.value ? "true" : "false"));
  const foldLabel = computed(() => item.value.title + "の下層");
  const icon = computed(() => item.value.icon);
  const isScopeRoot = depth === 0;
  const focusLabel = computed(() =>
    isScopeRoot ? "すでに「" + name.value + "」だけを表示しています" : "「" + name.value + "」だけを表示",
  );
  return (
    <div class="zwp-tree__item" style={{ "--zwp-tree-depth": depth }}>
      <div class={rowClass} data-tree-id={id}>
        <button
          type="button"
          class="zwp-tree__entry"
          data-tree-entry={id}
          data-zwp-tip={title}
          data-zwp-tip-slow
          aria-current={current}
          on:click={(event) => ctx.marks.pick(id, event)}
        >
          <ItemIcon store={store} icon={icon} />
          <span class="zwp-ellipsis">{name}</span>
          <span class="zwp-visually-hidden">{markNames}</span>
        </button>
        <NodeMarkDots store={store} id={id} />
        <Show when={showCount}>{() => <span class="zwp-tree__count">{count}</span>}</Show>
        <Show when={branch}>
          {() => (
            <>
              <button
                type="button"
                class="zwp-tree__focus"
                aria-label={focusLabel}
                data-zwp-tip={isScopeRoot ? "すでにここだけを表示しています" : "ここだけを表示"}
                aria-disabled={isScopeRoot ? "true" : null}
                tabindex={isScopeRoot ? -1 : null}
                on:click={() => {
                  if (!isScopeRoot) ctx.focusScope(id);
                }}
              >
                <ExtraGlyph name="focus-frame" />
              </button>
              <button
                type="button"
                class="zwp-tree__fold"
                tabindex={-1}
                aria-label={foldLabel}
                data-zwp-tip={computed(() => (expanded.value ? "下層を折りたたむ" : "下層を展開"))}
                aria-expanded={expandedAttr}
                on:click={() => tree.toggle(id)}
              >
                <Glyph store={store} name="chevron-right" />
              </button>
            </>
          )}
        </Show>
      </div>
      <Show when={showKids}>
        {() => (
          <div class="zwp-tree__branch" role="group">
            <TreeRows ctx={ctx} nodes={kids} depth={depth + 1} />
            <For each={groups} by={(collection) => collection.id}>
              {(collection) => <TreeCollectionItem ctx={ctx} item={collection} depth={depth + 1} />}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}

/**
 * A collection row: the stack mark, its name and member count. Members are browsed in the
 * details panel, so the tree lists none of them except the selected one, for context.
 */
function TreeCollectionItem(props: { ctx: TreeContext; item: ReadonlySignal<PlannerCollection>; depth: number }) {
  const { ctx, item, depth } = props;
  const { store, map } = ctx;
  const id = item.value.id;
  const active = computed(() => store.selection.value.has(id));
  const selectedMember = computed<CollectionPage[]>(() => {
    const entry = store.index.value.get(store.selectedId.value);
    return entry?.collectionId === id ? [entry.node] : [];
  });
  const hasMember = computed(() => selectedMember.value.length > 0);
  const holds = computed(() => ctx.marks.holders.value.has(id));
  const rowClass = computed(
    () =>
      "zwp-tree__row zwp-tree__row--collection" +
      (active.value ? " zwp-tree__row--active" : "") +
      (holds.value ? " zwp-tree__row--holds" : ""),
  );
  const current = currentState(store, id);
  const name = computed(() => nodeName(item.value, map.view.value.full));
  const markNames = computed(() => markNamesSuffix(ctx.marks.marksOf(id)));
  const countText = computed(() => formatCount(item.value.pages.length));
  const label = computed(() => name.value + "、コレクション、" + countText.value + " ページ" + markNames.value);
  const title = computed(() => item.value.title + "  コレクション · " + countText.value + " ページ" + markNames.value);
  return (
    <div class="zwp-tree__item zwp-tree__item--collection" style={{ "--zwp-tree-depth": depth }}>
      <div class={rowClass} data-tree-id={id} data-tree-kind="collection">
        <button
          type="button"
          class="zwp-tree__entry"
          data-tree-entry={id}
          data-zwp-tip={title}
          data-zwp-tip-slow
          aria-label={label}
          aria-current={current}
          on:click={(event) => ctx.marks.pick(id, event)}
        >
          <CollectionStackGlyph class="zwp-tree__icon zwp-tree__stack-icon" />
          <span class="zwp-ellipsis">{name}</span>
        </button>
        <NodeMarkDots store={store} id={id} />
        <span class="zwp-tree__count zwp-tree__count--collection" aria-hidden="true">
          {countText}
        </span>
      </div>
      <Show when={hasMember}>
        {() => (
          <div class="zwp-tree__branch" role="group">
            <For each={selectedMember} by={(member) => member.id}>
              {(member) => <TreeMemberRow ctx={ctx} member={member} depth={depth + 1} />}
            </For>
          </div>
        )}
      </Show>
    </div>
  );
}

/** The selected page of a collection, shown under its collection row. */
function TreeMemberRow(props: { ctx: TreeContext; member: ReadonlySignal<CollectionPage>; depth: number }) {
  const { ctx, member, depth } = props;
  const { store, map } = ctx;
  const id = member.value.id;
  const name = computed(() => nodeName(member.value, map.view.value.full));
  const markNames = computed(() => markNamesSuffix(ctx.marks.marksOf(id)));
  const title = computed(() => member.value.title + "  " + member.value.path + markNames.value);
  const icon = computed(() => member.value.icon);
  return (
    <div class="zwp-tree__item zwp-tree__item--member" style={{ "--zwp-tree-depth": depth }}>
      <div class="zwp-tree__row zwp-tree__row--active zwp-tree__row--member" data-tree-id={id}>
        <button
          type="button"
          class="zwp-tree__entry"
          data-tree-entry={id}
          data-zwp-tip={title}
          data-zwp-tip-slow
          aria-current="page"
          on:click={(event) => ctx.marks.pick(id, event)}
        >
          <ItemIcon store={store} icon={icon} />
          <span class="zwp-ellipsis">{name}</span>
          <span class="zwp-visually-hidden">{markNames}</span>
        </button>
        <NodeMarkDots store={store} id={id} />
      </div>
    </div>
  );
}

function CollectionSearchRow(props: { ctx: TreeContext; match: CollectionMatch; query: string }) {
  const { ctx, match, query } = props;
  const { store, map } = ctx;
  const collection = match.collection;
  const active = computed(() => store.selection.value.has(collection.id));
  const rowClass = computed(
    () => "zwp-tree__row zwp-tree__row--result zwp-tree__row--collection" + (active.value ? " zwp-tree__row--active" : ""),
  );
  const current = computed(() => (active.value ? "page" : null));
  const name = nodeName(collection, map.view.value.full);
  const count = formatCount(collection.pages.length);
  const markNames = computed(() => markNamesSuffix(ctx.marks.marksOf(collection.id)));
  return (
    <div class={rowClass} data-tree-id={collection.id} data-tree-kind="collection">
      <button
        type="button"
        class="zwp-tree__entry"
        data-tree-entry={collection.id}
        data-zwp-tip-slow
        data-zwp-tip={computed(() => collection.title + "  コレクション · " + count + " ページ" + markNames.value)}
        aria-current={current}
        on:click={(event) => ctx.marks.pick(collection.id, event)}
      >
        <CollectionStackGlyph class="zwp-tree__icon zwp-tree__stack-icon" />
        <span class="zwp-tree__result">
          <span class="zwp-ellipsis">
            <Highlighted text={name} query={query} />
          </span>
          <span class="zwp-tree__sub zwp-ellipsis">
            コレクション · {count} ページ · {nodeName(match.holder, map.view.value.full)}
          </span>
        </span>
        <span class="zwp-visually-hidden">{markNames}</span>
      </button>
      <NodeMarkDots store={store} id={collection.id} />
    </div>
  );
}

function SearchRow(props: { ctx: TreeContext; match: PageMatch; query: string }) {
  const { ctx, match, query } = props;
  const { store, map } = ctx;
  const node = match.node;
  const active = computed(() => store.selection.value.has(node.id));
  const rowClass = computed(() => "zwp-tree__row zwp-tree__row--result" + (active.value ? " zwp-tree__row--active" : ""));
  const current = computed(() => (active.value ? "page" : null));
  const name = nodeName(node, map.view.value.full);
  const markNames = computed(() => markNamesSuffix(ctx.marks.marksOf(node.id)));
  const titleHidden = name === node.title || !match.titleMatch;
  return (
    <div class={rowClass} data-tree-id={node.id}>
      <button
        type="button"
        class="zwp-tree__entry"
        data-tree-entry={node.id}
        data-zwp-tip-slow
        data-zwp-tip={computed(() => node.title + "  " + node.path + markNames.value)}
        aria-current={current}
        on:click={(event) => ctx.marks.pick(node.id, event)}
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
          {match.collection ? (
            <span class="zwp-tree__sub zwp-tree__sub--context zwp-ellipsis">
              <CollectionStackGlyph class="zwp-tree__context-icon" />
              {nodeName(match.holder!, map.view.value.full) + " › " + nodeName(match.collection, map.view.value.full)}
            </span>
          ) : null}
        </span>
        <span class="zwp-visually-hidden">{markNames}</span>
      </button>
      <NodeMarkDots store={store} id={node.id} />
    </div>
  );
}

function SearchResults(props: { ctx: TreeContext; root: ReadonlySignal<PlannerNode>; onWiden: () => void }) {
  const { ctx } = props;
  const { store, map } = ctx;
  // A narrowed sidebar searches its branch only; point out matches elsewhere so a scoped search on a
  // large site never looks empty when the page exists.
  const outside = (root: PlannerNode, query: string, inside: number) => {
    const project = store.project.value.root;
    if (root === project) return null;
    const total = searchTree(project, query).length;
    if (total <= inside) return null;
    return (
      <p class="zwp-tree__outside">
        <span>このブランチの外に {total - inside} 件</span>
        <button type="button" class="zwp-tree__broaden-button zwp-tree__outside-button" on:click={props.onWiden}>
          ツリー全体を検索
        </button>
      </p>
    );
  };
  // Rebuilt per query and name setting; selection updates inside stay live.
  const results = computed(() => [
    {
      key: [store.activeFile.value, props.root.value.id, store.query.value.trim(), map.view.value.full].join("\u0000"),
      query: store.query.value.trim(),
      root: props.root.value,
    },
  ]);
  return (
    <For each={results} by={(entry) => entry.key}>
      {(entry) => {
        const { query, root } = entry.value;
        const matches = searchTree(root, query);
        const hint = outside(root, query, matches.length);
        // The hint leads the list so it stays visible above a long run of in-branch matches.
        if (!matches.length) return [hint, <p class="zwp-tree__empty">一致するページがありません</p>];
        // Only the first rows mount, so a short query over thousands of collection pages stays light.
        const shown = matches.slice(0, SEARCH_RENDER_LIMIT);
        const rest = matches.length - shown.length;
        return [
          hint,
          ...shown.map((match) =>
            match.kind === "collection" ? (
              <CollectionSearchRow ctx={ctx} match={match} query={query} />
            ) : (
              <SearchRow ctx={ctx} match={match} query={query} />
            ),
          ),
          rest > 0 ? (
            <p class="zwp-tree__more" role="status">
              ほかに {formatCount(rest)} 件。検索語を足して絞り込んでください。
            </p>
          ) : null,
        ];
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
  const listRef: { current: HTMLElement | null } = { current: null };
  const inputRef: { current: HTMLInputElement | null } = { current: null };

  const { root: visibleRoot, narrowed } = tree;
  const searching = computed(() => store.query.value.trim() !== "");
  const roots = computed(() => [visibleRoot.value]);
  const branches = computed(() => treeBranchIds(visibleRoot.value));
  const foldable = computed(() => [visibleRoot.value.id, ...branches.value]);
  const anyClosed = computed(() => foldable.value.some((id) => tree.closed.value.has(id)));
  const foldDisabled = computed(() => searching.value || branches.value.length === 0);
  const foldTitle = computed(() => (anyClosed.value ? "ツリーをすべて展開" : "ツリーを折りたたむ"));
  const stats = computed(() => projectStats(store.project.value));
  const pageCount = computed(() => formatCount(stats.value.pages) + " ページ");
  const depthCount = computed(() => stats.value.depth + " 階層");
  const hasCollections = computed(() => stats.value.collections > 0);
  const collectionCount = computed(() => String(stats.value.collections));

  const focusEntryOf = (id: string) =>
    void flush().then(() => {
      if (scope.abortSignal.aborted) return;
      listRef.current?.querySelector<HTMLElement>(`[data-tree-entry="${CSS.escape(id)}"]`)?.focus();
    });
  const openRow = (id: string) => {
    if (!tree.closed.value.has(id)) return;
    const next = new Set(tree.closed.value);
    next.delete(id);
    tree.setClosed(next);
  };
  const ctx: TreeContext = {
    store,
    map,
    tree,
    marks: marksState(store),
    focusScope(id) {
      openRow(id);
      tree.setScope(id);
      focusEntryOf(id);
    },
  };
  const broaden = () => {
    const previous = visibleRoot.value.id;
    const next = broaderScope(store.project.value.root, tree.scope.value);
    openRow(scopeRoot(store.project.value.root, next).id);
    tree.setScope(next);
    focusEntryOf(previous);
  };

  // Reveal the selection: open its ancestors and scroll its row into view.
  let lastRevealed = "";
  scope.effect(() => {
    const id = store.selectedId.value;
    const entry = store.index.value.get(id) ?? store.collections.value.get(id);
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

  const openSearch = () => {
    store.leftOpen.value = true;
    void flush().then(() => inputRef.current?.focus());
  };
  scope.onActivate(() =>
    commandState(store).register(() => {
      const id = store.selectedId.value;
      const node = store.index.value.get(id)?.node;
      const branch = node !== undefined && hasKids(node);
      return [
        {
          id: "go.search",
          name: "サイトツリーを検索",
          icon: "folder-tree",
          keywords: "search find site tree filter",
          keys: SHORTCUTS.searchTree,
          run: openSearch,
        },
        {
          id: "map.narrow",
          name: "選択中のページだけを表示",
          icon: "focus-frame",
          keywords: "focus narrow scope branch only ここだけを表示 絞り込み",
          disabledReason: !branch
            ? "下層のあるページを選択すると使えます"
            : visibleRoot.value.id === id
              ? "すでにここだけを表示しています"
              : undefined,
          run: () => ctx.focusScope(id),
        },
      ];
    }),
  );
  scope.onActivate(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTyping(event.target) || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      openSearch();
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
        <ExtraGlyph name="layout-vertical" />
        <strong>サイトツリー</strong>
        <div class="zwp-spacer" />
        <ProjectNoteButton store={store} class="zwp-tree__note" />
        <button
          type="button"
          class="zwp-icon-button zwp-tree__fold-all"
          data-zwp-tip={foldTitle}
          aria-label={foldTitle}
          disabled={foldDisabled}
          on:click={() => {
            const next = new Set(tree.closed.value);
            if (anyClosed.value) foldable.value.forEach((id) => next.delete(id));
            else branches.value.forEach((id) => next.add(id));
            tree.setClosed(next);
          }}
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
        <kbd class="zwp-tree__kbd">{SHORTCUTS.searchTree}</kbd>
      </label>
      <Show when={narrowed}>
        {() => (
          <div class="zwp-tree__broaden">
            <button type="button" class="zwp-tree__broaden-button" on:click={broaden}>
              <span aria-hidden="true">↑</span>
              ツリーを広げる
            </button>
          </div>
        )}
      </Show>
      <nav class="zwp-tree__list" id="zwp-tree-list" aria-label="ページ一覧" ref={listRef} on:keydown={onListKey}>
        <Show when={searching} fallback={() => <TreeRows ctx={ctx} nodes={roots} depth={0} />}>
          {() => (
            <SearchResults
              ctx={ctx}
              root={visibleRoot}
              onWiden={() => {
                tree.setScope(null);
                inputRef.current?.focus();
              }}
            />
          )}
        </Show>
      </nav>
      <div class="zwp-tree__foot">
        <Glyph store={store} name="layers" />
        <span>{pageCount}</span>
        <span aria-hidden="true">·</span>
        <span>{depthCount}</span>
        <Show when={hasCollections}>
          {() => (
            <>
              <span aria-hidden="true">·</span>
              <span class="zwp-tree__foot-collections" data-zwp-tip="コレクションの数">
                <CollectionStackGlyph />
                <span class="zwp-visually-hidden">コレクション </span>
                {collectionCount}
              </span>
            </>
          )}
        </Show>
      </div>
    </div>
  );
}
