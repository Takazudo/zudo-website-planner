/**
 * Interface glyphs that zudo-icons does not provide (fold-all arrows, the spread grid, the selection box, the
 * horizontal and vertical trees, the circled chevron of select properties,
 * the focus frame of tree branches),
 * drawn in the rounded family's stroke style. Decorative.
 */
export type ExtraGlyphName =
  "collapse-all" | "expand-all" | "select-box" | "spread" | "layout-horizontal" | "layout-vertical" | "circle-chevron" | "focus-frame";

const PATHS: Record<ExtraGlyphName, string> = {
  "circle-chevron": "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM8 11l4 4 4-4",
  "collapse-all": "M7 3l5 5 5-5M7 21l5-5 5 5M4 12h16",
  "expand-all": "M7 8l5-5 5 5M7 16l5 5 5-5M4 12h16",
  "select-box": "M4 8V6a2 2 0 0 1 2-2h2M12 4h2M18 4a2 2 0 0 1 2 2v2M20 12v1M4 12v2M4 18a2 2 0 0 0 2 2h2M12 20h1M14 14l7 2.6-3 1.4-1.4 3z",
  spread:
    "M4 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM14 5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM4 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM14 15a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z",
  "focus-frame": "M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3",
  "layout-horizontal":
    "M2 10a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM16 4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM16 16a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1zM8 12h4m4-6h-4v12h4",
  "layout-vertical":
    "M10 2.5h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM3 16h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM17 16h4a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1zM12 8v4M5 16v-4h14v4",
};

export function ExtraGlyph(props: { name: ExtraGlyphName; class?: string }) {
  return (
    <span class={"zwp-glyph" + (props.class ? " " + props.class : "")} aria-hidden="true">
      <svg class="zwp-glyph-svg" viewBox="0 0 24 24" fill="none">
        <path d={PATHS[props.name]} stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
  );
}

export const isExtraGlyph = (name: string): name is ExtraGlyphName => Object.hasOwn(PATHS, name);
