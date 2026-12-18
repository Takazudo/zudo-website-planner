import { NULL_PERSISTENCE, type PersistenceAdapter, type PlannerStore } from "../state/store.js";

/** Creates the persistence adapter for the environment (task F). Placeholder: keeps edits in the tab. */
export function createPersistence(_store: PlannerStore): PersistenceAdapter {
  return NULL_PERSISTENCE;
}
