# Shape

**The default radius is 0. Only something you press is round.**

| Shape | Token | Applies to |
| --- | --- | --- |
| Square | none, declare nothing | dialogs; popovers and menus; toolbars, zoom box and minimap; bulk bar and toast; the floating details window; inline forms and confirmation boxes; text inputs, search fields, textareas, the note editor; code blocks; badges, counts, chips and swatches that only show something; list rows, even when the row is a button; the frame around a spread collection |
| Round | `--zwp-radius-md` | buttons; select boxes; segmented controls including their track; mark toggle chips; color swatches you click; page cards on the map, their collection stack and tiles |
| Round, small | `--zwp-radius-sm` | a small button inside a row or a track |
| Circle | `--zwp-radius-round` | circular buttons (the + / − toggle on the map, the parked-window balloon) and dots that signal a status |

`--zwp-radius-glyph` is a part of one icon, not a shape for components.

A plain `<button>` is round already, through the base layer. So most changes need no radius at all.

## Changing it

`styles/shape.css` is a closed list of selectors grouped by token. To add one:

1. Name what the user presses. If nothing happens on press, it stays square.
2. Add the selector to the matching group. Do not add a new value or a new token.
3. If a round element sits inside a bordered round one, subtract the border: `calc(var(--zwp-radius-md) - 1px)`.

Wrong, because a panel is not pressed, and the radius is outside `shape.css`:

```css
/* styles/details.css */
.zwp-details__summary {
  padding: var(--zwp-space-lg);
  border: 1px solid var(--zwp-color-line);
  border-radius: 8px;
}
```

Right:

```css
/* styles/details.css */
.zwp-details__summary {
  padding: var(--zwp-space-lg);
  border: 1px solid var(--zwp-color-line);
}
```
