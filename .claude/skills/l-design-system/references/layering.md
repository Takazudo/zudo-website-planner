# Layers

Two lists. Pick a name from them; do not write a number and do not add 1 to a token.

**App layers** compete with each other across the window, lowest first:

`--zwp-z-panel` → `-header` → `-float` (details window) → `-recall` (parked balloon) → `-drawer` (phone) → `-dialog` → `-toast`

**Local layers** compete only inside their own container:

| Container | Names, lowest first |
| --- | --- |
| Map card | `--zwp-z-map-stack-back`, `-stack-mid`, `-badge` |
| Map area | `--zwp-z-map-box` and `-float`, `-toolbar` and `-bulk`, `-tally`, `-popover` |
| Details panel | `--zwp-z-details-grip`, `-resize` |
| Site tree | `--zwp-z-tree-guide` |

- A modal dialog needs none of these. `showModal()` puts it in the browser's top layer, above every `z-index`.
- Something that must appear above an open dialog has to be in the top layer as well (`popover="manual"`).
- When an element is behind another although its number is higher, a parent has its own stacking context. Find the parent; do not raise the number.
- A new local layer needs a name that says what it is, next to its neighbours in `tokens.css`.
