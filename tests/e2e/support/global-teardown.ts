import { gitDirtyPlannerFiles, restorePlannerFiles } from "./planner-files.js";

export default function globalTeardown(): void {
  restorePlannerFiles();
  const dirty = gitDirtyPlannerFiles();
  if (dirty) throw new Error("The e2e suite left fixture planner files changed:\n" + dirty);
}
