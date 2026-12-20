import type { PlannerNode, PlannerProject, ProjectSettings } from "./types.js";
import { validateProject } from "./validate.js";

export interface SettingsChangeOptions {
  /** Renamed definition keys, old key → new key. Matching prop keys migrate across the project. */
  renames?: Readonly<Record<string, string>>;
  /** Property keys whose values are removed from every page, on explicit request (strict-mode conflicts). */
  removeKeys?: readonly string[];
}

const visit = (node: PlannerNode, fn: (node: PlannerNode) => void) => {
  fn(node);
  node.children?.forEach((child) => visit(child, fn));
  node.collections?.forEach((collection) => collection.pages.forEach(fn));
};

/**
 * Applies new project settings, migrating renamed keys on every page, and
 * validates the complete project. Removed definitions keep their values; in a
 * strict project (allowUnknown=false) such leftovers make validation fail, and
 * the caller must resolve the conflict explicitly. The input is not mutated.
 */
export function applySettingsChange(
  project: PlannerProject,
  settings: ProjectSettings,
  options: SettingsChangeOptions = {},
): PlannerProject {
  const next = structuredClone(project);
  const renames = Object.entries(options.renames ?? {}).filter(([from, to]) => from !== to);
  if (renames.length) {
    visit(next.root, (node) => {
      if (!node.props) return;
      for (const prop of node.props) {
        const target = renames.find(([from]) => from === prop.key);
        if (target) prop.key = target[1];
      }
    });
  }
  const drop = new Set(options.removeKeys ?? []);
  if (drop.size) {
    visit(next.root, (node) => {
      if (!node.props) return;
      node.props = node.props.filter((prop) => !drop.has(prop.key));
      if (!node.props.length) delete node.props;
    });
  }
  next.settings = structuredClone(settings);
  validateProject(next);
  return next;
}

/** Keys used on pages that a strict schema would reject after removing definitions. */
export function undefinedPropertyKeys(project: PlannerProject, settings: ProjectSettings = project.settings ?? {}): Map<string, string[]> {
  const defined = new Set((settings.properties ?? []).map((def) => def.key));
  const result = new Map<string, string[]>();
  visit(project.root, (node) => {
    for (const prop of node.props ?? []) {
      if (defined.has(prop.key)) continue;
      result.set(prop.key, [...(result.get(prop.key) ?? []), node.id]);
    }
  });
  return result;
}

/** Removes the given property keys from every page. Used to resolve strict-mode conflicts on request. */
export function removePropertyValues(project: PlannerProject, keys: readonly string[]): PlannerProject {
  const next = structuredClone(project);
  const drop = new Set(keys);
  visit(next.root, (node) => {
    if (!node.props) return;
    node.props = node.props.filter((prop) => !drop.has(prop.key));
  });
  return next;
}
