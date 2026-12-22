import { signal, type Signal } from "@takazudo/zfb/zudo-react";
import type { PlannerStore } from "../state/store.js";

/** UI state for the details area that other parts of the panel need to share. */
export interface DetailsState {
  /** Increments each time the icon picker opens; 0 means closed. */
  iconPicker: Signal<number>;
  /** Increments each time the property definition manager opens; 0 means closed. */
  fieldManager: Signal<number>;
  /** Increments each time the project note opens; 0 means closed. */
  projectNote: Signal<number>;
}

const states = new WeakMap<PlannerStore, DetailsState>();

export function detailsState(store: PlannerStore): DetailsState {
  let state = states.get(store);
  if (!state) {
    state = { iconPicker: signal(0), fieldManager: signal(0), projectNote: signal(0) };
    states.set(store, state);
  }
  return state;
}

let openCount = 0;
/** Opens a dialog by bumping its session counter, so its content rebuilds fresh. */
export function openDialog(target: Signal<number>): void {
  openCount += 1;
  target.value = openCount;
}
