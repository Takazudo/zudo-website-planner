import { computed, flush, For, getScope, Show } from "@takazudo/zfb/zudo-react";
import { displayLabel, type PlannerCollection } from "../../model/index.js";
import { renderMarkdown } from "../markdown/render.js";
import { NodeIcon } from "../icons/node-icon.js";
import { MarkBlock, NodeMarkDots } from "../marks/mark-parts.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { CollectionStackGlyph, formatCount } from "./collection-glyph.js";
import { collectionsState, filterMembers, MEMBER_PAGE_SIZE, windowFor } from "./collection-state.js";

const EMPTY: PlannerCollection = { id: "", title: "", pages: [] };

/**
 * Details of one collection: what it groups, where it sits, and a searchable list of its pages.
 * The list mounts a bounded window of rows; opening a row selects that page.
 */
export function CollectionBody(props: { store: PlannerStore; collectionId: string }) {
  const { store, collectionId } = props;
  const scope = getScope();
  const state = collectionsState(store);
  const view = state.view(store.activeFile.value, collectionId);
  const listId = "zwp-collection-list-" + collectionId;
  const listRef: { current: HTMLOListElement | null } = { current: null };
  const inputRef: { current: HTMLInputElement | null } = { current: null };

  const entry = computed(() => store.collections.value.get(collectionId));
  const collection = computed(() => entry.value?.collection ?? EMPTY);
  const holder = computed(() => {
    const parentId = entry.value?.parentId;
    return parentId ? store.index.value.get(parentId)?.node : undefined;
  });
  const title = computed(() => collection.value.title);
  const shortLabel = computed(() => collection.value.label ?? "");
  const noShortLabel = computed(() => !collection.value.label || collection.value.label === collection.value.title);
  const holderLabel = computed(() => (holder.value ? displayLabel(holder.value) : ""));
  const total = computed(() => collection.value.pages.length);
  const totalText = computed(() => formatCount(total.value) + " ページ");
  const body = computed(() => collection.value.body ?? "");
  const noBody = computed(() => body.value.trim() === "");
  const html = computed(() => renderMarkdown(body.value));

  const matches = computed(() => filterMembers(collection.value, view.query.value));
  const start = computed(() => Math.min(view.start.value, Math.max(0, matches.value.length - 1)));
  const shown = computed(() => matches.value.slice(start.value, start.value + view.limit.value));
  const rest = computed(() => matches.value.length - start.value - shown.value.length);
  const hasRest = computed(() => rest.value > 0);
  const hasBefore = computed(() => start.value > 0);
  const resetWindow = () => {
    view.start.value = 0;
    view.limit.value = MEMBER_PAGE_SIZE;
  };
  const nothing = computed(() => matches.value.length === 0);
  const searching = computed(() => view.query.value.trim() !== "");
  const status = computed(() => {
    const n = matches.value.length;
    const s = shown.value.length;
    if (!total.value) return "このコレクションにはまだページがありません。";
    if (searching.value && !n) return "一致するページがありません。";
    const base = searching.value ? "一致 " + formatCount(n) + " 件" : formatCount(n) + " 件";
    if (s >= n) return base;
    return base + "（" + formatCount(start.value + 1) + "–" + formatCount(start.value + s) + " 件目を表示中）";
  });
  const moreText = computed(() => "さらに " + formatCount(Math.min(MEMBER_PAGE_SIZE, rest.value)) + " 件を表示");
  const beforeText = computed(() => "前の " + formatCount(Math.min(MEMBER_PAGE_SIZE, start.value)) + " 件を表示");

  const rows = () => [...(listRef.current?.querySelectorAll<HTMLElement>(".zwp-collection__member") ?? [])];
  const focusMember = (id: string) =>
    void flush().then(() => {
      if (scope.abortSignal.aborted) return;
      const row = listRef.current?.querySelector<HTMLElement>(`[data-member-id="${CSS.escape(id)}"]`);
      row?.scrollIntoView({ block: "nearest" });
      row?.focus();
    });

  // Coming back from a member: show its row again and give it focus.
  scope.onActivate(() => {
    const target = state.returnTo.value;
    if (!target) return;
    state.returnTo.value = null;
    const position = matches.value.findIndex((page) => page.id === target);
    if (position === -1) {
      void flush().then(() => inputRef.current?.focus());
      return;
    }
    const next = windowFor(position, { start: start.value, limit: view.limit.value });
    view.start.value = next.start;
    view.limit.value = next.limit;
    focusMember(target);
  });

  const onListKey = (event: KeyboardEvent) => {
    const current = (event.target as HTMLElement).closest<HTMLElement>(".zwp-collection__member");
    if (!current) return;
    const all = rows();
    const at = all.indexOf(current);
    let next: HTMLElement | undefined;
    if (event.key === "ArrowDown") next = all[Math.min(all.length - 1, at + 1)];
    else if (event.key === "ArrowUp") next = at === 0 ? (inputRef.current ?? undefined) : all[at - 1];
    else if (event.key === "Home") next = all[0];
    else if (event.key === "End") next = all[all.length - 1];
    else return;
    event.preventDefault();
    next?.focus();
  };

  return (
    <div class="zwp-details__cols zwp-collection">
      <div class="zwp-details__main">
        <div class="zwp-details__title">
          <CollectionStackGlyph class="zwp-details__title-icon zwp-collection__title-icon" />
          <h1 id="zwp-details-page-title">{title}</h1>
        </div>
        <p class="zwp-collection__kind">
          <span class="zwp-collection__badge">コレクション</span>
          <span>{totalText}</span>
        </p>
        <div class="zwp-details__meta" hidden={noShortLabel}>
          <span>短い名前</span>
          <span>{shortLabel}</span>
        </div>
        <div class="zwp-details__meta">
          <span>親ページ</span>
          <button
            type="button"
            class="zwp-details__parent"
            on:click={() => {
              if (holder.value) store.select(holder.value.id);
            }}
          >
            <span class="zwp-ellipsis">{holderLabel}</span>
            <Glyph store={store} name="chevron-right" />
          </button>
        </div>
        <MarkBlock store={store} ids={computed(() => [collectionId])} />
        <section class="zwp-details__block zwp-note" aria-label="ノート" hidden={noBody}>
          <div class="zwp-note__head">
            <h2 class="zwp-note__title">ノート</h2>
          </div>
          <div class="zwp-markdown zwp-note__view" rawHtml={html} />
        </section>
        <p class="zwp-collection__hint">
          コレクションの名前と所属ページは JSON で編集します。各ページのノートとプロパティは、ページを開いて編集できます。
        </p>
      </div>
      <div class="zwp-details__side">
        <section class="zwp-details__block zwp-collection__members" aria-labelledby="zwp-collection-members">
          <h2 id="zwp-collection-members" class="zwp-details__heading">
            ページ一覧 <span class="zwp-details__count">{computed(() => formatCount(total.value))}</span>
          </h2>
          <label class="zwp-collection__search">
            <Glyph store={store} name="search" />
            <input
              ref={inputRef}
              type="search"
              class="zwp-collection__query"
              placeholder="このコレクション内を検索"
              aria-label="このコレクション内を名前・URLで検索"
              aria-controls={listId}
              modelValue={view.query}
              on:input={resetWindow}
              on:keydown={(event) => {
                if (event.isComposing) return;
                if (event.key === "ArrowDown" || event.key === "Enter") {
                  const first = rows()[0];
                  if (!first) return;
                  event.preventDefault();
                  if (event.key === "Enter") first.click();
                  else first.focus();
                } else if (event.key === "Escape" && view.query.value) {
                  event.preventDefault();
                  view.query.value = "";
                  resetWindow();
                }
              }}
            />
          </label>
          <p class="zwp-collection__status" role="status">
            {status}
          </p>
          <button
            type="button"
            class="zwp-collection__more zwp-collection__more--before"
            hidden={computed(() => !hasBefore.value)}
            on:click={() => {
              const from = start.value;
              const to = Math.max(0, from - MEMBER_PAGE_SIZE);
              view.start.value = to;
              view.limit.value += from - to;
              const first = matches.value[from - 1];
              if (first) focusMember(first.id);
            }}
          >
            {beforeText}
          </button>
          <ol
            class="zwp-collection__list"
            id={listId}
            ref={listRef}
            aria-label="コレクションのページ"
            on:keydown={onListKey}
            hidden={nothing}
          >
            <For each={shown} by={(page) => page.id}>
              {(page) => {
                const name = computed(() => displayLabel(page.value));
                const path = computed(() => page.value.path);
                const icon = computed(() => page.value.icon);
                const tip = computed(() => page.value.title + "  " + page.value.path);
                return (
                  <li class="zwp-collection__item">
                    <button
                      type="button"
                      class="zwp-collection__member"
                      data-member-id={page.value.id}
                      data-zwp-tip={tip}
                      data-zwp-tip-slow
                      on:click={() => {
                        state.openedFrom.value = page.value.id;
                        store.select(page.value.id);
                      }}
                    >
                      <For each={computed(() => [{ icon: icon.value ?? "" }])} by={(item) => item.icon}>
                        {(item) => <NodeIcon store={store} id={item.value.icon || undefined} class="zwp-collection__member-icon" />}
                      </For>
                      <span class="zwp-collection__member-copy">
                        <span class="zwp-collection__member-name">{name}</span>
                        <span class="zwp-collection__member-path">{path}</span>
                      </span>
                      <NodeMarkDots store={store} id={page.value.id} />
                      <Glyph store={store} name="chevron-right" class="zwp-details__chevron" />
                    </button>
                  </li>
                );
              }}
            </For>
          </ol>
          <Show when={hasRest}>
            {() => (
              <button
                type="button"
                class="zwp-collection__more"
                on:click={() => {
                  const from = start.value + view.limit.value;
                  view.limit.value += MEMBER_PAGE_SIZE;
                  const next = matches.value[from];
                  if (next) focusMember(next.id);
                }}
              >
                {moreText}
              </button>
            )}
          </Show>
        </section>
      </div>
    </div>
  );
}
