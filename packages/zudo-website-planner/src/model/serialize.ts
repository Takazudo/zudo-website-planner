import type { PlannerProject } from "./types.js";
import { upgradeProject } from "./upgrade.js";
import { assertProject } from "./validate.js";

/** Canonical on-disk text: two-space JSON with a trailing newline. */
export function serializeProject(project: PlannerProject): string {
  return JSON.stringify(project, null, 2) + "\n";
}

/** Parses JSON text, converts legacy version 1 input and validates the result. */
export function parseProject(text: string): PlannerProject {
  return assertProject(upgradeProject(JSON.parse(text)));
}
