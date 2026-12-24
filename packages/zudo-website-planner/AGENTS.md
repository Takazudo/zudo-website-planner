Tests follow `tests/AGENTS.md` at the repository root.

# Package

- The model, the UI and the ZFB integration are one package on purpose: they must always run at the same version. Separate them with subpath exports, not with new packages.
- zudo-react has no context API, so the store is passed down as a prop.

# Styling

- Corner radius is 0. Only something you press is round, and only `styles/shape.css` declares a radius.
- No raw color, font size, weight, spacing, shadow or `z-index`: use a `--zwp-*` token from `styles/tokens.css`.
- Components never use `--zwp-palette-*` and have no dark-theme rules of their own.
- zudo-wind utilities are emitted outside the cascade layers, so a utility class always wins on the element that has it.
- Every dialog uses the one `.zwp-dialog` frame.
- Explain a control with `data-zwp-tip`, never with `title`. An icon without text also needs an `aria-label`.
- Run `npm run lint:css`, and look at the change in light and dark, at 1440px and 390px.
- Before you change CSS or UI, load the skill `l-design-system` (`.claude/skills/l-design-system/SKILL.md`).

# Commands

A new action for people also gets a command in the palette: add its id to `COMMAND_GROUPS` in `src/app/commands/command-state.ts`, provide it with `commandState(store).register(...)` where the action lives, and call the same function as the button. Give it English keywords, and a `disabledReason` when it cannot run. Shortcut labels come from `src/app/ui/shortcuts.ts`.
