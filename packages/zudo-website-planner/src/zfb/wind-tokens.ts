/**
 * zudo-wind tokens that map utility names to the planner's semantic CSS
 * custom properties (styles/tokens.css). Theme switching happens in CSS.
 */
export const windTokens = {
  spacingUnit: "0.25rem",
  spacing: {
    "hsp-2xs": "var(--zwp-hsp-2xs)",
    "hsp-xs": "var(--zwp-hsp-xs)",
    "hsp-sm": "var(--zwp-hsp-sm)",
    "hsp-md": "var(--zwp-hsp-md)",
    "hsp-lg": "var(--zwp-hsp-lg)",
    "vsp-2xs": "var(--zwp-vsp-2xs)",
    "vsp-xs": "var(--zwp-vsp-xs)",
    "vsp-sm": "var(--zwp-vsp-sm)",
    "vsp-md": "var(--zwp-vsp-md)",
    "vsp-lg": "var(--zwp-vsp-lg)",
  },
  colors: {
    fg: "var(--zwp-color-fg)",
    muted: "var(--zwp-color-muted)",
    surface: "var(--zwp-color-surface)",
    paper: "var(--zwp-color-paper)",
    soft: "var(--zwp-color-soft)",
    line: "var(--zwp-color-line)",
    border: "var(--zwp-color-border)",
    accent: "var(--zwp-color-accent)",
    "accent-fg": "var(--zwp-color-accent-fg)",
    "accent-strong": "var(--zwp-color-accent-strong)",
    "accent-pale": "var(--zwp-color-accent-pale)",
    danger: "var(--zwp-color-danger)",
  },
  radii: { sm: "var(--zwp-radius-sm)", md: "var(--zwp-radius-md)", round: "var(--zwp-radius-round)" },
  fontSizes: {
    xs: { size: "var(--zwp-text-xs)" },
    sm: { size: "var(--zwp-text-sm)" },
    base: { size: "var(--zwp-text-base)" },
    lg: { size: "var(--zwp-text-lg)" },
  },
  fontWeights: { normal: "450", medium: "550", semibold: "650" },
};
