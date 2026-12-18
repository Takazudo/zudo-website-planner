import type { PlannerStore } from "../state/store.js";

/** True when node icons are enabled and the id exists in the installed catalog. */
export function hasNodeIcon(store: PlannerStore, id: string | undefined): id is string {
  return Boolean(store.config.icons.enabled && id && Object.hasOwn(store.icons.icons, id));
}

/**
 * A node's optional icon. Unknown or disabled icons render nothing, so a node
 * without an icon keeps a clean text-only layout. The stored id is untouched.
 */
export function NodeIcon(props: { store: PlannerStore; id: string | undefined; class?: string }) {
  if (!hasNodeIcon(props.store, props.id)) return null;
  return (
    <span
      class={"zwp-node-icon" + (props.class ? " " + props.class : "")}
      aria-hidden="true"
      rawHtml={props.store.icons.icons[props.id].svg}
    />
  );
}
