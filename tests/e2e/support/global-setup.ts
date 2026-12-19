import { backupPlannerFiles, gitDirtyPlannerFiles } from "./planner-files.js";

export default function globalSetup(): void {
  const dirty = gitDirtyPlannerFiles();
  if (dirty) throw new Error("Fixture planner files have uncommitted changes; the e2e suite would overwrite them:\n" + dirty);
  backupPlannerFiles();
}
