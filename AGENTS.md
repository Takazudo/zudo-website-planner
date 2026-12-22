# Planner documentation

For changes to planner behavior, schema, CLI, initializer, public demo, compatibility, or contributor workflows, add a concise user-facing note in the same PR to both files:

- `apps/docs/src/content/docs/changelog/unreleased.mdx`
- `apps/docs/src/content/docs-ja/changelog/unreleased.mdx`

Keep matching paths, ordering and links. Put newest changes first, cite the issue or PR inline, and link to instructions instead of repeating them. Skip typo-only changes. Keep the two CategoryNav indexes as the only history navigation.

Follow `docs/release.md` for maintainer-approved publication. Manifest versions and schema numbers are not releases. Check both scoped packages with `npm view` and compare GitHub release records. To release, use `/l-make-release` (`.claude/skills/l-make-release/SKILL.md`): its release PR moves the Unreleased notes to matching `changelog/v<version>.mdx` pages and updates each package's `CHANGELOG.md` before publication. Keep Unreleased first and version pages newest first via sidebar_position.

Use the Node version from mise.toml. Run `npm ci`, `npm ci --prefix apps/docs`, `npm run build:package`, `npm run check:docs-examples`, `npm --prefix apps/docs run check` and `npm run docs:build` (includes check:dist). Check both home links and locale switching in the built site.

# Tests

- Pure logic: Vitest. Markup, focus, pointer, CSS or layout: Playwright `published`. Saving: Playwright `local`. Specs live in `tests/e2e/{published,local,demo}/`; anywhere else they would not run.
- Select by role and accessible name, through the helpers in `tests/e2e/support/`. Never by `title`.
- No fixed waits without a written reason. Load the page once per test unless the reload is the subject.
- Never weaken, skip or retry a test to get green. When you remove one, name what still covers its behavior.

Details: `apps/docs/src/content/docs/development/testing.mdx`.

# Styling

- Corner radius is 0. Only something you press is round, and only `styles/shape.css` declares a radius.
- No raw color, font size, weight, spacing, shadow or `z-index`: use a `--zwp-*` token from `styles/tokens.css`.
- Components never use `--zwp-palette-*` and have no dark-theme rules of their own.
- Every dialog uses the one `.zwp-dialog` frame.
- Explain a control with `data-zwp-tip`, never with `title`. An icon without text also needs an `aria-label`.
- Run `npm run lint:css`, and look at the change in light and dark, at 1440px and 390px.
- Before you change CSS or UI, load the skill `l-design-system` (`.claude/skills/l-design-system/SKILL.md`).

# Commands

A new action for people also gets a command in the palette: add its id to `COMMAND_GROUPS` in `src/app/commands/command-state.ts`, provide it with `commandState(store).register(...)` where the action lives, and call the same function as the button. Give it English keywords, and a `disabledReason` when it cannot run. Shortcut labels come from `src/app/ui/shortcuts.ts`.
