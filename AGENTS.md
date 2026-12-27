Rules for one part of the repository are next to it: `packages/zudo-website-planner/AGENTS.md` (code, styling, commands) and `tests/AGENTS.md` (every test, unit tests too). Read them before you change that part.

# Changelog

For changes to planner behavior, schema, CLI, initializer, public demo, compatibility, or contributor workflows, add a concise user-facing note in the same PR to both files:

- `apps/docs/src/content/docs/changelog/unreleased.mdx`
- `apps/docs/src/content/docs-ja/changelog/unreleased.mdx`

Keep matching paths, ordering and links. Put newest changes first, cite the issue or PR inline, and link to instructions instead of repeating them. Skip typo-only changes. Keep the two CategoryNav indexes as the only history navigation.

# Documentation

Do not describe how the code works inside: it repeats the code and drifts from it. Write what helps a person use the planner, and the specifications, background and reasons that the code cannot show. When you remove or move a docs page, add a redirect in `apps/docs/scripts/finalize-dist.mjs`.

# Releases

Publish only with the maintainer's approval, through `/l-release` (`.agents/skills/l-release/SKILL.md`). Manifest versions and schema numbers are not releases: check both packages with `npm view` and compare the GitHub releases.

# Checks

Use the Node version from mise.toml. `CONTRIBUTING.md` lists the checks and when each is needed. After a docs change, also check both home links and locale switching in the built site.

## Repository workflows

Use npm with mise Node at the root and independently in apps/docs. Follow CONTRIBUTING.md, including build and docs checks. Feature, dependency and sync PRs target develop after cutover. Release PRs merge frozen develop into a branch from main and target main. Before develop exists use main. Only main pushes deploy both sites. Only the approved Release dispatch on main publishes both packages. See docs/release.md.

Read the relevant repository file directly in clients without discovery. Invoke mutations explicitly. Claude and Grok wrappers forward arguments. The old l-make-release spelling aliases l-release.

- `.agents/skills/l-release/SKILL.md` for reviewed delivery
- `.agents/skills/l-release-audit/SKILL.md` for read-only review
- `.agents/skills/l-release-recover/SKILL.md` for interrupted work
- `.agents/skills/l-zudo-bump/SKILL.md` for first-party planning
- `.agents/skills/l-deps-bump/SKILL.md` for combined updates

Run `node scripts/agent-workflows/check.mjs` (add --write to regenerate wrappers) and `node --test scripts/agent-workflows/contract.test.mjs` after npm ci. Keep maintenance files out of the consumer template, packages and public docs.
