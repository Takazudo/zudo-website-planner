import { MAX_DEPTH } from "./limits.js";
import { ProjectValidationError } from "./validate.js";

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Converts a legacy version 1 project (R01 summary/sections/type/status fields)
 * into version 2. Any other input is returned unchanged.
 */
export function upgradeProject(value: unknown): unknown {
  if (!isRecord(value) || value.version !== 1) return value;
  const out = structuredClone(value) as Record<string, unknown>;
  const convert = (node: unknown, depth: number) => {
    if (!isRecord(node) || depth > MAX_DEPTH) throw new ProjectValidationError("旧形式の階層を確認してください。");
    const notes: unknown[] = [node.summary];
    if (Array.isArray(node.sections) && node.sections.length) notes.push("## ページ構成\n" + node.sections.map((t) => "- " + t).join("\n"));
    notes.push(node.body);
    node.body = notes.filter(Boolean).join("\n\n");
    const props = (Array.isArray(node.props) ? node.props : []) as unknown[];
    for (const key of ["type", "status"]) {
      if (key in node) {
        props.push({ key, value: node[key] });
        delete node[key];
      }
    }
    node.props = props;
    delete node.summary;
    delete node.sections;
    for (const child of (node.children as unknown[] | undefined) ?? []) convert(child, depth + 1);
  };
  convert(out.root, 0);
  out.version = 2;
  return out;
}
