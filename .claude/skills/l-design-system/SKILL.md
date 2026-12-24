---
name: l-design-system
description: >-
  Design rules for the planner UI: corners, spacing, type, color, shadows, layers, dialogs and shared
  controls. Use whenever you write, change or review CSS, class names, markup or any visible UI in
  packages/zudo-website-planner, including a new dialog, popover, button, toolbar or list, even when the
  request does not mention design.
---

# Planner design system

The planner is a quiet working tool: square surfaces, thin lines, one accent color. Generated UI tends to come back rounded, pill-shaped and shadowed. **When unsure: square, flat, neutral.**

## Rules

1. Corner radius is 0. Only something you press is round, and only `styles/shape.css` declares a radius. → [shape.md](references/shape.md)
2. No raw color, font size, font weight, spacing, shadow or `z-index` in a component. Use a `--zwp-*` token from `styles/tokens.css`. → [tokens.md](references/tokens.md)
3. Components use semantic tokens (`--zwp-color-*`), never `--zwp-palette-*`. The dark theme overrides semantic tokens only; a component has no dark rule of its own.
4. The app has 7 layers and 12 local ones, each with a name. A new raw number is never the fix. → [layering.md](references/layering.md)
5. Every modal dialog is `.zwp-dialog`. No second frame, backdrop or heading style. → [components.md](references/components.md)
6. A control explains itself with `data-zwp-tip`, never `title`. → [components.md](references/components.md)
7. One primary button per surface, at most. Accent color marks the selected thing or that button, nothing else.
8. A shadow belongs to something that floats over other content: dialog, popover, toolbar on the map, toast. Panels, list rows, cards in a form and inputs have none.
9. On touch, text fields keep `--zwp-text-xl` (16px). iOS zooms the page when a smaller field gets the focus.

## Workflow

1. Look for an existing class before writing one: `ui/`, then the stylesheet of the area (the files in `styles/` are named after the areas).
2. Write the CSS in the stylesheet of that area, inside `@layer zwp-components`.
3. Run `npm run lint:css`. An ignore comment needs a reason that a reviewer would accept; there are none today.
4. Look at the result in light and dark, at 1440px and 390px. Unit tests do not see layout.
5. A new dialog or floating surface goes into `tests/e2e/published/shape.spec.ts`.

`styles/tokens.css` is the source for values. These files explain which token to reach for, and do not repeat the list.
