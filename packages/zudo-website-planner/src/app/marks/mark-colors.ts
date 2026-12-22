import type { MarkColor, MarkDefinition } from "../../model/index.js";

export const MARK_COLOR_LABELS: Record<MarkColor, string> = {
  red: "赤",
  yellow: "黄",
  green: "緑",
  teal: "青緑",
  blue: "青",
  purple: "紫",
  pink: "ピンク",
  gray: "グレー",
};

/** Marks added by 例から始める. A new project defines none. */
export const EXAMPLE_MARKS: readonly MarkDefinition[] = [
  { id: "check", color: "yellow", label: "詳細を確認" },
  { id: "layout", color: "green", label: "独自レイアウト" },
  { id: "missing", color: "red", label: "コンテンツ不足" },
  { id: "video", color: "purple", label: "YouTube動画あり" },
];

const colorVar = (color: MarkColor) => `var(--zwp-color-mark-${color})`;

/** Sets the color that swatches, dots, chips and bars inside the element use. */
export const markColorStyle = (color: MarkColor) => ({ "--zwp-mark": colorVar(color) });

/** Tint and border of a marked card: one equal, hard-edged part per mark, in legend order. */
export function markCardStyle(marks: readonly MarkDefinition[]): Record<string, string> {
  if (!marks.length) return {};
  const at = (index: number) => Math.round((index / marks.length) * 10000) / 100 + "%";
  const stops = marks.map(
    ({ color }, i) => `color-mix(in srgb, ${colorVar(color)} var(--zwp-mark-tint), var(--zwp-color-surface)) ${at(i)} ${at(i + 1)}`,
  );
  return {
    "--zwp-mark-fill": `linear-gradient(100deg, ${stops.join(", ")})`,
    "--zwp-mark-edge": `color-mix(in srgb, ${colorVar(marks[0].color)} 65%, var(--zwp-color-surface))`,
  };
}

/** Suffix for tooltips and accessible names, so marks do not depend on color alone. */
export const markNamesSuffix = (marks: readonly MarkDefinition[]) =>
  marks.length ? "、マーク: " + marks.map((mark) => mark.label).join("、") : "";
