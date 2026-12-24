Rules for one part of the repository are next to it: `packages/zudo-website-planner/AGENTS.md` (code, styling, commands) and `tests/AGENTS.md` (every test, unit tests too). Read them before you change that part.

# Changelog

For changes to planner behavior, schema, CLI, initializer, public demo, compatibility, or contributor workflows, add a concise user-facing note in the same PR to both files:

- `apps/docs/src/content/docs/changelog/unreleased.mdx`
- `apps/docs/src/content/docs-ja/changelog/unreleased.mdx`

Keep matching paths, ordering and links. Put newest changes first, cite the issue or PR inline, and link to instructions instead of repeating them. Skip typo-only changes. Keep the two CategoryNav indexes as the only history navigation.

# Documentation

Do not describe how the code works inside: it repeats the code and drifts from it. Write what helps a person use the planner, and the specifications, background and reasons that the code cannot show. When you remove or move a docs page, add a redirect in `apps/docs/scripts/finalize-dist.mjs`.

# Releases

Publish only with the maintainer's approval, through `/l-make-release` (`.claude/skills/l-make-release/SKILL.md`). Manifest versions and schema numbers are not releases: check both packages with `npm view` and compare the GitHub releases.

# Checks

Use the Node version from mise.toml. `CONTRIBUTING.md` lists the checks and when each is needed. After a docs change, also check both home links and locale switching in the built site.
