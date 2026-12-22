---
name: l-make-release
description: >-
  Release both npm packages (@takazudo/zudo-website-planner and
  @takazudo/create-zudo-website-planner) at one version: choose the version, write the English and
  Japanese changelog and both CHANGELOG.md files, merge the release PR, publish through the Release
  workflow, check the GitHub release notes and test the published packages. Use when the user says
  'make release', 'l-make-release', 'version bump', or asks to publish a new version.
user-invocable: true
argument-description: "Optional: a version (0.2.0) or major / minor / patch, and --confirm to ask before publishing to npm"
---

# /l-make-release

Both packages always share one version. npm publication happens only in `.github/workflows/release.yml` through OIDC: never run `npm login`, `npm publish` or `npm dist-tag`, and never push a tag yourself. `docs/release.md` holds the background and the one-time npm setup.

A user invoking this skill has approved the whole release, publication included. Run it to the end without other prompts. With `--confirm`, ask once right before step 6, showing the version and the English notes.

Commands use `gh api` because cloud sessions refuse most other `gh` commands. In them, `REPO=Takazudo/zudo-website-planner`.

## 1. Preflight

Stop and report if any of these fails:

- The checkout is clean and at the latest `origin/main`.
- CI for that commit succeeded.
- No `Release` run is queued or in progress: `gh api "repos/$REPO/actions/workflows/release.yml/runs?per_page=3"`.
- The current manifest version is fully released: both packages show it in `npm view <name>@<version> version`, and the GitHub release `v<version>` exists. If not, an earlier release is unfinished. Finish that one first (step 6 can be repeated safely).

## 2. Choose the version

Read every commit and merged PR since the last release tag, with its diff:

```sh
git fetch origin --tags
LAST=$(git tag -l 'v*' --sort=-v:refname | head -1)
git log "$LAST"..origin/main --oneline
git diff "$LAST"..origin/main --stat
```

Use the version or mode the user gave. Otherwise, while the project is `0.x`, a breaking change takes a minor bump and everything else a patch bump. From 1.0.0, breaking takes major, `feat` minor, everything else patch.

If nothing under `packages/` changed since the last tag, stop and say so: the published packages would be identical. Continue only if the user then asks for it.

The version must be new on npm and higher than the last one. A hyphenated prerelease is not supported yet: the workflow would publish it as `latest`.

## 3. Bump

On a new branch from `origin/main`, change the old version to the new one in:

- `packages/zudo-website-planner/package.json` and `packages/create-zudo-website-planner/package.json` (`version`)
- `packages/create-zudo-website-planner/bin/init.js` (`RUNTIME_VERSION`)
- `apps/demo/package.json` (dependency on the runtime)
- `package-lock.json`: run `npm install --package-lock-only --ignore-scripts`, then check that only our own three version lines changed
- `docs/release.md` (the example command)
- In `apps/docs/src/content/docs/` and `docs-ja/`: `getting-started/first-project.mdx`, `reference/cli.mdx`, `reference/initializer.mdx`, `reference/runtime-exports.mdx`

Another dependency can have the same version number (`@takazudo/zudo-editor` was also at 0.1.5), so read the diff instead of trusting a blanket replacement. Then find leftovers with `git grep -nF "<old version>"`. Statements about the past (changelog pages, "0.1.3 and earlier reject it") keep the old version.

## 4. Write the changelog

The notes are written before publication and merged in the release PR. Write from the actual changes in step 2, not only from the Unreleased page: add what it misses and drop what is not true.

### Site pages

Move the entries of `unreleased.mdx` to a new `v<version>.mdx` in both `apps/docs/src/content/docs/changelog/` and `apps/docs/src/content/docs-ja/changelog/`:

```mdx
---
title: v<version>
description: <one sentence with the main user-facing changes>
sidebar_position: 2
---

Released: <YYYY-MM-DD> ([GitHub release](https://github.com/Takazudo/zudo-website-planner/releases/tag/v<version>), [`@takazudo/zudo-website-planner`](https://www.npmjs.com/package/@takazudo/zudo-website-planner/v/<version>), [`@takazudo/create-zudo-website-planner`](https://www.npmjs.com/package/@takazudo/create-zudo-website-planner/v/<version>))

### Breaking Changes

### Features

### Bug Fixes

### Other Changes
```

- Japanese uses `リリース日: <YYYY-MM-DD>（…）` and `### 破壊的変更`, `### 機能`, `### バグ修正`, `### その他の変更`. Leave out empty sections.
- Both languages have the same entries, order and links. Newest first within a section.
- Say what changed for the user, and what they must do if it is breaking. Cite the PR or issue inline and link to the guide. Include data format compatibility with older versions.
- Leave out CI, tests and refactoring with no effect on users or contributors.
- Add 1 to `sidebar_position` of every older version page and of `changelog/index.mdx`. Unreleased stays at 1.
- Reset both `unreleased.mdx` pages to `No changes since [v<version>](./v<version>.mdx) yet.` and `[v<version>](./v<version>.mdx) 以降の変更はまだありません。`. The next change replaces that line with `Changes since …:` / `… 以降の変更:` and a list.

### Package changelogs

Each package ships an English `CHANGELOG.md`. Under `## [Unreleased]`, whose text stays `No unreleased changes yet.`, add `## [<version>] - <YYYY-MM-DD>` with the same `###` sections and a `[<version>]:` link at the end of the file, containing only what matters to users of that package. Check `git diff "$LAST"..origin/main --stat -- packages/<name>` for each, since the template also carries the schema and the agent instructions:

| File                                                | Owns                                                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| `packages/zudo-website-planner/CHANGELOG.md`        | Planner UI, data model, validator, CLI, preset, schema, dependencies   |
| `packages/create-zudo-website-planner/CHANGELOG.md` | Initializer behavior, and the template and samples of a new project    |

A change that affects both goes into both. A package with no change of its own gets `- No package-specific changes.` Do not borrow the other package's notes. Changes to the documentation site and the live demo go only on the site pages.

Relative links do not work outside the site. Turn `../guides/color-marks.mdx#x` into `https://zudo-website-planner.zudolab.dev/docs/guides/color-marks/#x`. If an older released version is missing from a file, add it too.

## 5. Check and merge the release PR

Use the Node.js version in `mise.toml`.

```sh
npm ci && npm ci --prefix apps/docs
npm run format:check && npm run typecheck && npm test
npm run build:package && npm run check:docs-examples
npm --prefix apps/docs run check && npm run docs:build
npm pack --dry-run -w @takazudo/zudo-website-planner -w @takazudo/create-zudo-website-planner
```

The dry run must list `CHANGELOG.md` in both packages. CI and the Release workflow run the end-to-end and packed-initializer tests.

Commit as `chore: release v<version>`, push, and open a PR to `main` with the English notes in its body. When CI passes, merge it with a regular merge commit. Do not merge anything else until publication ends: the workflow refuses to publish if `main` has moved.

## 6. Publish

Wait for CI on the merge commit, check that `main` is still that commit, then start the workflow:

```sh
gh api -X POST "repos/$REPO/actions/workflows/release.yml/dispatches" -f ref=main -f "inputs[version]=<version>"
```

Follow the run to the end. It verifies, publishes the runtime and then the initializer, and creates the tag and GitHub release.

If it fails, read the job log first. If npm accepted the packages and only `Confirm both versions on the registry` timed out, wait until `npm view` shows both versions, then re-run the failed jobs: `gh api -X POST "repos/$REPO/actions/runs/<run id>/rerun-failed-jobs"`. A version already on npm is skipped, so the same version can also be started again after another temporary failure. Never republish, unpublish or move a tag. If the source has to change:

- before anything was published, fix it in a new PR and start the same version again;
- after either package was published, fix it in a new PR and release the next patch version.

If the release is abandoned, move the notes back to Unreleased, since the merged page says it was released.

## 7. Check the GitHub release notes

The workflow fills the GitHub release from the English `v<version>.mdx` through `scripts/release-notes.mjs`: without the `Released:` line, with links to the documentation site, and with a last line that records the commit. Preview it before the release PR with `node scripts/release-notes.mjs <version>`. After publication, check that `gh api "repos/$REPO/releases/tags/v<version>" --jq .body` shows the notes. Cloud sessions cannot edit releases, so report a wrong body instead of patching it.

## 8. Test what was published

- `npm view <name> version dist-tags` shows the new version as `latest` for both packages.
- The release tag points at the merge commit.
- In an empty directory outside the repository: `npm create @takazudo/zudo-website-planner@latest check-plan`, then `npm install`, `npm run validate` and `npm run build` in `check-plan`. Its `package.json` depends on the new version.
- <https://zudo-website-planner.zudolab.dev/docs/changelog/> and its `/ja/` page list the version, and the links on the new pages work.

## Report

Lead with the outcome. Give the version, the main changes, and links to the GitHub release, both npm pages, the release PR and the workflow run. Name anything that was skipped or failed.
