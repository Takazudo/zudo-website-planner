import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";

/** Save status, change count and data dialog controls (task F). Placeholder. */
export function DataControls(props: { store: PlannerStore }) {
  return (
    <button type="button" class="zwp-outlined" disabled>
      <Glyph store={props.store} name="code" />
      データ
    </button>
  );
}
