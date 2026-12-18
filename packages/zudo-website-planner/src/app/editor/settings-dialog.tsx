import type { PlannerStore } from "../state/store.js";
import { Glyph } from "../ui/glyph.js";

/** User settings button and dialog (task E). Placeholder. */
export function SettingsButton(props: { store: PlannerStore }) {
  return (
    <button type="button" class="zwp-icon-button" aria-label="ユーザー設定" title="ユーザー設定" disabled>
      <Glyph store={props.store} name="settings" />
    </button>
  );
}
