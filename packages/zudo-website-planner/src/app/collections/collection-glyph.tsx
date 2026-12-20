/** Three offset squares: the mark of a collection in the tree, on the map and in details. Decorative. */
export function CollectionStackGlyph(props: { class?: string }) {
  return (
    <span class={"zwp-glyph zwp-collection-glyph" + (props.class ? " " + props.class : "")} aria-hidden="true">
      <svg class="zwp-glyph-svg" viewBox="0 0 24 24" fill="none">
        <path
          d="M8 3.5h11a1.5 1.5 0 0 1 1.5 1.5v11M5.5 6h11A1.5 1.5 0 0 1 18 7.5v11M4.5 8.5h10A1.5 1.5 0 0 1 16 10v10a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 3 20V10a1.5 1.5 0 0 1 1.5-1.5z"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </span>
  );
}

const counter = new Intl.NumberFormat("ja-JP");

/** Grouped digits for member counts, for example 1,500. */
export function formatCount(value: number): string {
  return counter.format(value);
}
