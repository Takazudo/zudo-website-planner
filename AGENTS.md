# Planner documentation

For changes to planner behavior, schema, CLI, initializer, public demo, compatibility, or contributor workflows, add a concise user-facing note in the same PR to both files:

- `apps/docs/src/content/docs/changelog/unreleased.mdx`
- `apps/docs/src/content/docs-ja/changelog/unreleased.mdx`

Keep matching paths, ordering and links. Put newest changes first, cite the issue or PR inline, and link to instructions instead of repeating them. Skip typo-only changes. Keep the two CategoryNav indexes as the only history navigation.

Follow `docs/release.md` for maintainer-approved publication. Manifest versions and schema numbers are not releases. Check both scoped packages with `npm view` and compare GitHub release records. To release, use `/l-make-release` (`.claude/skills/l-make-release/SKILL.md`): its release PR moves the Unreleased notes to matching `changelog/v<version>.mdx` pages and updates each package's `CHANGELOG.md` before publication. Keep Unreleased first and version pages newest first via sidebar_position.

Use the Node version from mise.toml. Run `npm ci`, `npm ci --prefix apps/docs`, `npm run build:package`, `npm run check:docs-examples`, `npm --prefix apps/docs run check` and `npm run docs:build` (includes check:dist). Check both home links and locale switching in the built site.
