import type { PlannerStore } from "../state/store.js";

/** Interface icon from the bundled zudo-icons subset. Decorative: labels live on the control. */
export function Glyph(props: { store: PlannerStore; name: string; class?: string }) {
  const svg = props.store.uiIcons[props.name];
  if (!svg) return null;
  return <span class={"zwp-glyph" + (props.class ? " " + props.class : "")} aria-hidden="true" rawHtml={svg} />;
}
