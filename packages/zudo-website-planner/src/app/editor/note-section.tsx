import { computed, type ReadonlySignal } from "@takazudo/zfb/zudo-react";
import { renderMarkdown } from "../markdown/render.js";
import type { PlannerStore } from "../state/store.js";

/**
 * The details panel's ノート section: rendered Markdown, and in edit mode the
 * zudo-editor with autosave, finish and cancel (task E). Placeholder.
 */
export function NoteSection(props: { store: PlannerStore; pageId: ReadonlySignal<string> }) {
  const html = computed(() => renderMarkdown(props.store.index.value.get(props.pageId.value)?.node.body ?? ""));
  return <section class="zwp-note" rawHtml={html} />;
}
