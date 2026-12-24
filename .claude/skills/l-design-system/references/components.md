# Shared components

## Dialog

Use `ModalDialog` from `src/app/ui/modal-dialog.tsx`. It renders this frame, moves the focus back on close and labels the dialog:

```html
<dialog class="zwp-dialog zwp-example" aria-labelledby="…">
  <div class="zwp-dialog__body">
    <div class="zwp-dialog__head"><h2>…</h2> close button</div>
    …
    <div class="zwp-dialog__foot"><span class="zwp-spacer"></span> cancel, then the primary button</div>
  </div>
</dialog>
```

- The width is `--zwp-dialog-width` on the dialog's own class. The default is 750px, and a small screen limits it to 95vw.
- The review, data and preferences dialogs open themselves, because they do work around it. They still use the frame classes.
- A dialog styles its content only: no border, corner, shadow, backdrop, padding or heading size.

- The command palette (`src/app/commands/command-palette.tsx`) uses the frame too, with a search field in place of the heading. Do not build a second searchable list of actions: register a command, as `packages/zudo-website-planner/AGENTS.md` describes.

## Buttons

| Class | For |
| --- | --- |
| none | a quiet action in a toolbar or dialog foot |
| `.zwp-outlined` | an action that must look like a button on its own |
| `.zwp-primary` | the one action that completes the surface |
| `.zwp-danger` | the confirming step of something destructive |
| `.zwp-icon-button` | an icon without text. It needs an `aria-label` |

Buttons get their height, corner, hover and focus ring from the base layer. Do not restyle those.

## Tooltip

One element for the whole app, `src/app/ui/tooltip.tsx`. A control opts in with attributes:

```tsx
<button
  type="button"
  class="zwp-icon-button"
  aria-label="全体を表示"
  data-zwp-tip="全体を表示"
  data-zwp-tip-keys={SHORTCUTS.fitMap}
>
```

- `data-zwp-tip` says what pressing does now. It may be a computed value, and an open tip follows it.
- `data-zwp-tip-keys` is the shortcut, from `ui/shortcuts.ts`. Do not write it into the text.
- `data-zwp-tip-slow` is for rows and cards whose tip is the name of a page.
- The tip is not a name. A control without visible text, at any window width, needs an `aria-label` too.
- Leave the tip out when it would only repeat a visible label.
- `title` on an element fails a unit test. The `title` of `ModalDialog` is a heading and fine.

## Segmented control

Two to three exclusive choices: `.zwp-segmented` with `aria-pressed` buttons, or a `radiogroup` as in the theme dialog. The track is `--zwp-color-soft`, and the current choice is the surface color with `--zwp-shadow-pressed`. For four or more choices use a select.

## Icons

`<Glyph>` with a name from `UI_ICON_IDS`, which come from zudo-icons. Do not paste an SVG. The icon follows the text color.
