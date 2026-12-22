import type { PlannerStore } from "../state/store.js";

/** Switches the project after asking about unconfirmed note drafts. False when the person decided to stay. */
export function requestProjectSwitch(store: PlannerStore, file: string): boolean {
  if (store.drafts.value.size > 0 && !globalThis.confirm("確定していないノートの下書きがあります。プロジェクトを切り替えますか？"))
    return false;
  store.switchProject(file);
  return true;
}
