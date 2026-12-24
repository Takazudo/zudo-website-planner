import { computed, flush, For, getScope, Show, signal, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { displayLabel, type PlannerNode } from "../../model/index.js";
import { CollectionBody } from "../collections/collection-details.js";
import { CollectionStackGlyph, formatCount } from "../collections/collection-glyph.js";
import { collectionsState } from "../collections/collection-state.js";
import { NoteSection, pageNote, pageNoteArea } from "../editor/note-section.js";
import { hasNodeIcon, NodeIcon } from "../icons/node-icon.js";
import { MarkBlock, NodeMarkDots } from "../marks/mark-parts.js";
import { SelectionDetails } from "../marks/selection-details.js";
import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";
import { detailsState, openDialog } from "./details-state.js";
import { PropertySection } from "./property-section.js";

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = value;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function TitleIcon(props: { store: PlannerStore; node: ReadonlySignal<PlannerNode> }) {
  const { store, node } = props;
  if (!store.config.icons.enabled) return null;
  const iconId = computed(() => node.value.icon);
  const known = computed(() => hasNodeIcon(store, node.value.icon));
  const keyed = computed(() => [{ id: iconId.value ?? "" }]);
  const art = () => (
    <For each={keyed} by={(item) => item.id}>
      {(item) => <NodeIcon store={store} id={item.value.id || undefined} class="zwp-details__title-icon" />}
    </For>
  );
  return (
    <Show when={store.canEdit} fallback={art}>
      {() => (
        <button
          type="button"
          class="zwp-details__icon-button"
          aria-label="ページのアイコンを変更"
          data-zwp-tip="ページのアイコンを変更"
          aria-haspopup="dialog"
          on:click={() => openDialog(detailsState(store).iconPicker)}
        >
          {art()}
          <span class="zwp-details__icon-add" hidden={known}>
            <Glyph store={store} name="plus" />
          </span>
        </button>
      )}
    </Show>
  );
}

function PathRow(props: { store: PlannerStore; node: ReadonlySignal<PlannerNode> }) {
  const { store, node } = props;
  const scope = getScope();
  const feedback = signal("");
  let timer: ReturnType<typeof setTimeout> | undefined;
  scope.onCleanup(() => clearTimeout(timer));
  const path = computed(() => node.value.path);
  const copied = computed(() => feedback.value !== "");
  const label = computed(() => (feedback.value === "" ? "パスをコピー" : feedback.value));
  return (
    <div class="zwp-details__route">
      <span class="zwp-details__path">{path}</span>
      <button
        type="button"
        class="zwp-icon-button zwp-details__copy"
        aria-label={label}
        data-zwp-tip={label}
        data-copied={computed(() => (copied.value ? "true" : "false"))}
        on:click={async () => {
          const ok = await copyText(node.value.path);
          if (scope.abortSignal.aborted) return;
          feedback.value = ok ? "パスをコピーしました" : "コピーできませんでした。ブラウザの権限を確認してください。";
          clearTimeout(timer);
          timer = setTimeout(() => {
            feedback.value = "";
          }, 2200);
        }}
      >
        <Glyph store={store} name={"copy"} />
      </button>
      <span class="zwp-details__feedback" role="status">
        {feedback}
      </span>
    </div>
  );
}

function UnknownIconNote(props: { store: PlannerStore; node: ReadonlySignal<PlannerNode> }) {
  const { store, node } = props;
  const unknown = computed(() => Boolean(node.value.icon) && store.config.icons.enabled && !hasNodeIcon(store, node.value.icon));
  const hiddenUnknown = computed(() => !unknown.value);
  const id = computed(() => node.value.icon ?? "");
  return (
    <div class="zwp-details__meta" hidden={hiddenUnknown}>
      <span>アイコン</span>
      <span class="zwp-details__unknown-icon" data-zwp-tip="インストール済みのアイコンにない ID です。値はそのまま保持されます。">
        <code>{id}</code>（未登録）
      </span>
    </div>
  );
}

function Children(props: { store: PlannerStore; node: ReadonlySignal<PlannerNode> }) {
  const { store, node } = props;
  const kids = computed(() => (node.value.children ?? []).map((child) => ({ id: child.id, label: displayLabel(child), icon: child.icon })));
  const has = computed(() => kids.value.length > 0);
  const count = computed(() => kids.value.length);
  return (
    <Show when={has}>
      {() => (
        <section class="zwp-details__block" aria-labelledby="zwp-details-children">
          <h2 id="zwp-details-children" class="zwp-details__heading">
            下層ページ <span class="zwp-details__count">{count}</span>
          </h2>
          <For each={kids} by={(kid) => kid.id + "\u0000" + (kid.icon ?? "") + "\u0000" + kid.label}>
            {(kid) => (
              <button type="button" class="zwp-details__child" on:click={() => store.select(kid.value.id)}>
                <NodeIcon store={store} id={kid.value.icon} />
                <span class="zwp-details__child-label">{kid.value.label}</span>
                <NodeMarkDots store={store} id={kid.value.id} />
                <Glyph store={store} name="chevron-right" class="zwp-details__chevron" />
              </button>
            )}
          </For>
        </section>
      )}
    </Show>
  );
}

/** Collections below a page, kept apart from its child pages: they group pages, they are not pages. */
function Collections(props: { store: PlannerStore; node: ReadonlySignal<PlannerNode> }) {
  const { store, node } = props;
  const groups = computed(() =>
    (node.value.collections ?? []).map((c) => ({ id: c.id, label: displayLabel(c), count: formatCount(c.pages.length) })),
  );
  const has = computed(() => groups.value.length > 0);
  const count = computed(() => groups.value.length);
  return (
    <Show when={has}>
      {() => (
        <section class="zwp-details__block" aria-labelledby="zwp-details-collections">
          <h2 id="zwp-details-collections" class="zwp-details__heading">
            コレクション <span class="zwp-details__count">{count}</span>
          </h2>
          <For each={groups} by={(group) => group.id + "\u0000" + group.label + "\u0000" + group.count}>
            {(group) => (
              <button
                type="button"
                class="zwp-details__child zwp-details__child--collection"
                aria-label={group.value.label + "、コレクション、" + group.value.count + " ページ"}
                on:click={() => store.select(group.value.id)}
              >
                <CollectionStackGlyph />
                <span class="zwp-details__child-label">{group.value.label}</span>
                <NodeMarkDots store={store} id={group.value.id} />
                <span class="zwp-details__child-count">{group.value.count}</span>
                <Glyph store={store} name="chevron-right" class="zwp-details__chevron" />
              </button>
            )}
          </For>
        </section>
      )}
    </Show>
  );
}

/** For a page inside a collection: which collection holds it, its position, and the way back to the list. */
function CollectionContext(props: { store: PlannerStore; pageId: string }) {
  const { store, pageId } = props;
  const scope = getScope();
  const state = collectionsState(store);
  const backRef: { current: HTMLButtonElement | null } = { current: null };
  const entry = computed(() => store.index.value.get(pageId));
  const collection = computed(() => {
    const id = entry.value?.collectionId;
    return id ? store.collections.value.get(id)?.collection : undefined;
  });
  const missing = computed(() => !collection.value);
  const name = computed(() => (collection.value ? displayLabel(collection.value) : ""));
  const position = computed(() =>
    collection.value ? formatCount((entry.value?.index ?? 0) + 1) + " / " + formatCount(collection.value.pages.length) : "",
  );
  const backLabel = computed(() => "コレクション「" + name.value + "」の一覧に戻る");
  // Opened from the collection list: the way back takes focus, so keyboard users keep their place.
  scope.onActivate(() => {
    if (state.openedFrom.value !== pageId) return;
    state.openedFrom.value = null;
    void flush().then(() => {
      if (!scope.abortSignal.aborted) backRef.current?.focus();
    });
  });
  return (
    <div class="zwp-details__meta zwp-details__collection" hidden={missing}>
      <span>コレクション</span>
      <button
        ref={backRef}
        type="button"
        class="zwp-details__parent zwp-details__collection-back"
        aria-label={backLabel}
        data-zwp-tip={backLabel}
        on:click={() => {
          const c = collection.value;
          if (!c) return;
          state.returnTo.value = pageId;
          store.select(c.id);
        }}
      >
        <CollectionStackGlyph class="zwp-details__collection-icon" />
        <span class="zwp-ellipsis">{name}</span>
        <span class="zwp-details__collection-position">{position}</span>
      </button>
    </div>
  );
}

/** Details of one page. Rebuilt per selected page, so note editing state never crosses pages. */
function PageBody(props: { store: PlannerStore; pageId: string }) {
  const { store, pageId } = props;
  const fallback: PlannerNode = store.project.value.root;
  const node = computed(() => store.index.value.get(pageId)?.node ?? fallback);
  const parent = computed(() => {
    const parentId = store.index.value.get(pageId)?.parentId;
    return parentId ? store.index.value.get(parentId)?.node : undefined;
  });
  const title = computed(() => node.value.title);
  const shortLabel = computed(() => node.value.label ?? "");
  const noShortLabel = computed(() => !node.value.label || node.value.label === node.value.title);
  const noParent = computed(() => !parent.value);
  const parentLabel = computed(() => (parent.value ? displayLabel(parent.value) : ""));
  const note = computed(() => pageNote(store, pageId));
  return (
    <div class="zwp-details__cols">
      <div class="zwp-details__main">
        <div class="zwp-details__title">
          <TitleIcon store={store} node={node} />
          <h1 id="zwp-details-page-title">{title}</h1>
        </div>
        <PathRow store={store} node={node} />
        <div class="zwp-details__meta" hidden={noShortLabel}>
          <span>短い名前</span>
          <span>{shortLabel}</span>
        </div>
        <div class="zwp-details__meta" hidden={noParent}>
          <span>親ページ</span>
          <button
            type="button"
            class="zwp-details__parent"
            on:click={() => {
              if (parent.value) store.select(parent.value.id);
            }}
          >
            <span class="zwp-ellipsis">{parentLabel}</span>
            <Glyph store={store} name="chevron-right" />
          </button>
        </div>
        <CollectionContext store={store} pageId={pageId} />
        <UnknownIconNote store={store} node={node} />
        <MarkBlock store={store} ids={computed(() => [pageId])} />
        <PropertySection store={store} node={node} />
      </div>
      <div class="zwp-details__side">
        <div class="zwp-details__block zwp-details__note">
          <NoteSection store={store} target={note} area={pageNoteArea(store)} label="ノート" heading="ノート" headingLevel={2} />
        </div>
        <Children store={store} node={node} />
        <Collections store={store} node={node} />
      </div>
    </div>
  );
}

export function PageDetails(props: { store: PlannerStore }) {
  const { store } = props;
  const several = computed(() => store.selection.value.size > 1);
  const pages = computed(() => {
    const id = store.selectedId.value;
    const collection = store.collections.value.has(id);
    return [{ key: store.activeFile.value + "\u0000" + id + (collection ? "\u0000c" : ""), id, collection }];
  });
  return (
    <Show
      when={several}
      fallback={() => (
        <For each={pages} by={(page) => page.key}>
          {(page) =>
            page.value.collection ? (
              <CollectionBody store={store} collectionId={page.value.id} />
            ) : (
              <PageBody store={store} pageId={page.value.id} />
            )
          }
        </For>
      )}
    >
      {() => <SelectionDetails store={store} />}
    </Show>
  );
}
