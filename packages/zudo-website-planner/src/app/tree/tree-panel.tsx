import type { PlannerStore } from "../state/store.js";

/** Site tree panel (task C). Placeholder until the tree task lands. */
export function TreePanel(props: { store: PlannerStore }) {
  return <div class="zwp-tree-panel">サイトツリー ({props.store.project.value.name})</div>;
}
