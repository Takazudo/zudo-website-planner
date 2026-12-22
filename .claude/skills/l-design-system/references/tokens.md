# Tokens

`styles/tokens.css` has three tiers. A component uses the second and third.

| Tier | Names | Rule |
| --- | --- | --- |
| Palette | `--zwp-palette-*` | The only place for a raw color. Used by semantic tokens only |
| Semantic | `--zwp-color-*`, `--zwp-space-*`, `--zwp-text-*`, `--zwp-weight-*`, `--zwp-shadow-*`, `--zwp-font-*`, `--zwp-z-*` | The default choice |
| Component | `--zwp-node-*`, `--zwp-header-height`, … | A measurement of one component that must stay exact |

## Which one

| You need | Use |
| --- | --- |
| Space inside a button or between an icon and its text | `--zwp-space-sm` or `-md` |
| Space inside a popover, form or box | `--zwp-space-lg` or `-xl` |
| Space inside a dialog | nothing: `.zwp-dialog__body` has it |
| Space between two related controls | `--zwp-space-xs` or `-sm` |
| Space between two sections | `--zwp-space-xl` |
| Body text | `--zwp-text-base`, inherited, so declare nothing |
| Labels, help text, toolbar buttons | `--zwp-text-sm` |
| Counts, badges, meta data | `--zwp-text-xs` |
| Dialog heading | nothing: `.zwp-dialog__head` has it |
| Text next to a value it describes | `--zwp-color-muted` |
| A divider | `--zwp-color-line`; the border of an input or button is `--zwp-color-border` |
| A quiet background | `--zwp-color-soft` (hover, track) or `--zwp-color-paper` (input, code) |
| Selected | `--zwp-color-accent-pale` behind, `--zwp-color-accent-strong` for text |
| Something destructive | `--zwp-color-danger` |

Allowed without a token: `0`, `auto` and `1px`. Widths, heights and offsets (`top`, `inset`) of one component are measurements, not spacing, and may be raw.

## Adding one

- A value 1 or 2px off the scale is not a reason for a token. Take the nearest step.
- Add a component token when the exact number matters outside CSS or keeps two things aligned, such as map card padding, which the layout measures. Say why in a comment.
- A new color goes in as a palette entry plus a semantic token with a value for both themes. For transparency use `color-mix()` on a token.
- Do not use weight 550 where 500 is meant: a font without a medium weight picks bold.
- `--zwp-hsp-*` and `--zwp-vsp-*` are public names for generated projects. This package does not use them.
- Names in `src/zfb/wind-tokens.ts` are public too. Removing one goes into the changelog.
