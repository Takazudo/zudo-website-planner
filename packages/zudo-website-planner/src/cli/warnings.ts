import { ICON_ID_PATTERN, type ProjectProblem } from "../model/index.js";

/** The icon ids of the configured family. */
export interface KnownIcons {
  family: string;
  ids: ReadonlySet<string>;
}

// $schema is not planner data, but editors read it to find the JSON Schema.
const PROJECT_KEYS = ["version", "name", "body", "settings", "root", "$schema"];
const SETTINGS_KEYS = ["allowUnknown", "properties", "marks"];
const DEFINITION_KEYS = ["key", "type", "label", "options", "required"];

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** The candidate that a mistyped key most likely stands for. */
function nearest(key: string, candidates: readonly string[]): string | undefined {
  const best = candidates
    .map((candidate) => ({ candidate, distance: editDistance(key.toLowerCase(), candidate.toLowerCase()) }))
    .sort((a, b) => a.distance - b.distance)
    .at(0);
  return best && best.distance <= Math.min(2, Math.floor(best.candidate.length / 2)) ? best.candidate : undefined;
}

/** Likely mistakes that the format allows, so the planner would ignore them without a word. */
export function findProjectWarnings(project: unknown, icons?: KnownIcons): ProjectProblem[] {
  const warnings: ProjectProblem[] = [];
  if (!isRecord(project)) return warnings;

  const checkKeys = (value: unknown, known: readonly string[], where: string) => {
    if (!isRecord(value)) return;
    for (const key of Object.keys(value)) {
      if (known.includes(key)) continue;
      const near = nearest(
        key,
        known.filter((candidate) => !Object.hasOwn(value, candidate)),
      );
      warnings.push({
        message: `${where} "${key}" は定義にないキーです。` + (near ? `"${near}" の誤りではありませんか。` : ""),
        where: [],
      });
    }
  };
  checkKeys(project, PROJECT_KEYS, "最上位の");
  checkKeys(project.settings, SETTINGS_KEYS, "settings の");
  if (isRecord(project.settings) && Array.isArray(project.settings.properties))
    project.settings.properties.forEach((definition, index) => checkKeys(definition, DEFINITION_KEYS, `settings.properties[${index}] の`));

  if (icons) {
    const unknown = new Map<string, string[]>();
    const visit = (node: unknown, where: string) => {
      if (!isRecord(node)) return;
      const { icon } = node;
      if (typeof icon === "string" && ICON_ID_PATTERN.test(icon) && !icons.ids.has(icon))
        unknown.set(icon, [...(unknown.get(icon) ?? []), where]);
      for (const field of ["children", "collections", "pages"])
        if (Array.isArray(node[field])) node[field].forEach((child, index) => visit(child, `${where}.${field}[${index}]`));
    };
    visit(project.root, "root");
    for (const [icon, where] of unknown)
      warnings.push({
        message: `icon の "${icon}" は zudo-icons（${icons.family}）にない ID です。zudo-website-planner icons で一覧を確認してください。`,
        where,
      });
  }
  return warnings;
}
