import type { PlannerStore } from "../state/store.js";

/** Page details panel and its dock/float host (task D). Placeholder. */
export function DetailsHost(props: { store: PlannerStore }) {
  return (
    <aside class="zwp-details-host" aria-label="ページ詳細">
      {props.store.selectedId}
    </aside>
  );
}
