/** The zudo-website-planner symbol, shared with the documentation site (apps/docs/public/img/logo.svg). */
export function BrandMark(props: { class?: string } = {}) {
  return (
    <svg class={props.class ?? "zwp-brand__mark"} viewBox="0 0 100 100" fill="currentColor" aria-hidden="true">
      <path d="M30 4H70V34H55V44H84V62H98V96H87V73H71V96H60V62H74V54H26V62H40V96H29V73H13V96H2V62H16V44H45V34H30Z" />
    </svg>
  );
}
