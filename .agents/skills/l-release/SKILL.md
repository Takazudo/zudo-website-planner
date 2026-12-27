---
name: l-release
description: Prepare or ship a reviewed planner round with optional version or major/minor/patch and --confirm.
disable-model-invocation: true
---

# l-release

Both packages always share one version. npm publication happens only in `.github/workflows/release.yml` through OIDC: never run `npm login`, `npm publish` or `npm dist-tag`, and never push a tag yourself. `docs/release.md` holds the background and the one-time npm setup.

Only an explicit maintainer release invocation (including l-make-release) authorizes the full named round. A request for preparation or a version bump alone stops before merge and dispatch. Only when --confirm was supplied, ask once immediately before dispatch with version and English notes. Otherwise proceed under the explicit authorization without another prompt. Use gh api with REPO=Takazudo/zudo-website-planner.

## 1. Freeze one round

Check clean latest origin/main, remote permissions, trusted publisher configuration, protections, required reviews, both green CI jobs and current refs. Read all open PRs, release branches, workflow runs (including pending), releases, tags, both npm versions, attestations and latest tags and both Cloudflare deploy steps and smoke results. Record last verified SHA per destination. If an earlier manifest, PR, claim, release or delivery is unfinished use l-release-recover first. Stop on ambiguous state.

For a new authorized round reserve both npm destinations and main together by POST repos/$REPO/git/refs with ref refs/heads/release/planner and sha equal to main (create only, never update an existing claim). On contention re-read and join the existing round without writing. Recheck refs and active jobs. Record main, develop and destination baselines, intended targets, scope, approval and progress in the release PR or linked issue. Only the owner writes. Keep the claim until verified sync, then remove only the owned unchanged tip. Coordinate against further main merges.

Keep the reservation separate from the PR head because GitHub auto-deletes merged branches. Create a fresh release branch at the recorded main SHA and merge --no-ff the recorded develop SHA only. Show commits and paths against each delivered SHA and stop on unapproved extras for a narrow request. Leave later work on develop. Run l-release-audit on the candidate and repair gaps on this branch. Record delivery or skip rationale separately for each target. The two npm packages ship together or both skip. Both sites deploy automatically on a main push, even for package-only work.

## 2. Choose the version

Read every commit and merged PR since the last verified release tag, with its diff (LAST points to that tag).

```sh
git fetch origin --tags
git log "$LAST"..HEAD --oneline
git diff "$LAST"..HEAD --stat
```

Use the requested version or mode only if compatible with the combined impact of both packages. Otherwise, while the project is `0.x`, a breaking change takes a minor bump and everything else a patch bump. From 1.0.0, breaking takes major, `feat` minor, everything else patch.

If package contents are unchanged, skip npm and version edits unless explicitly requested. For an authorized site-only round proceed to PR verification, site checks and sync.

The version must be new on npm and higher than the last one. A hyphenated prerelease is not supported yet: the workflow would publish it as `latest`.

## 3. Bump

On the temporary release branch, change the old version to the new one in:

- `packages/zudo-website-planner/package.json` and `packages/create-zudo-website-planner/package.json` (`version`)
- `packages/create-zudo-website-planner/bin/init.js` (`RUNTIME_VERSION`)
- `apps/demo/package.json` (dependency on the runtime)
- `package-lock.json`: run `npm install --package-lock-only --ignore-scripts`, then check that only our own three version lines changed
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

Each package ships an English `CHANGELOG.md`. Under `## [Unreleased]`, whose text stays `No unreleased changes yet.`, add `## [<version>] - <YYYY-MM-DD>` with the same `###` sections and a `[<version>]:` link at the end of the file, containing only what matters to users of that package. Check `git diff "$LAST"..HEAD --stat -- packages/<name>` for each, since the template also carries the schema and the agent instructions:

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

Run the contract checks in AGENTS.md and all CONTRIBUTING checks. Commit as `chore: release v<version>`, push normally and open a main PR with English notes. Repeat l-release-audit on the final diff. Use the exported authorize(round, facts) in scripts/agent-workflows/release.mjs after merge and before npm dispatch, following the contract test for the evidence shape. For site-only releases leave out npm and GitHub release steps. Record base, head, tested merge candidate, tree, version and authorized destinations for review and both CI results. Require all live protection checks and reviews too. No labels, skipped checks or old approvals. Rebuild and re-review after any change including bots, preserving frozen develop. With authority merge normally at the reviewed head and verify both parents and tree. Hold further main merges until delivery completes.

## 6. Publish

Verify accepted main SHA and successful push CI at that SHA, including actual deploy and smoke steps. Honor --confirm. Only the authorized maintainer dispatches:

```sh
gh api -X POST "repos/$REPO/actions/workflows/release.yml/dispatches" -f ref=main -f "inputs[version]=<version>" -f "inputs[accepted]=<merge SHA>" -f "inputs[remaining]=both"
```

Record run ID and results in order (runtime, initializer, GitHub release). On interruption use l-release-recover.

## 7. Check the GitHub release notes

The workflow fills the GitHub release from the English `v<version>.mdx` through `scripts/release-notes.mjs`: without the `Released:` line, with links to the documentation site, and with a last line that records the commit. Preview it before the release PR with `node scripts/release-notes.mjs <version>`. After publication, check that `gh api "repos/$REPO/releases/tags/v<version>" --jq .body` shows the notes. Cloud sessions cannot edit releases, so report a wrong body instead of patching it.

## 8. Test what was published

- `npm view <name> version dist-tags` shows the new version as `latest` for both packages.
- The release tag points at the merge commit.
- In an empty directory outside the repository: `npm create @takazudo/zudo-website-planner@latest check-plan`, then `npm install`, `npm run validate` and `npm run build` in `check-plan`. Its `package.json` depends on the new version.
- <https://zudo-website-planner.zudolab.dev/docs/changelog/> and its `/ja/` page list the version, and the links on the new pages work.

Verify each registry integrity and provenance against the run, accepted SHA and packed artifact. Smoke changed demo and documentation paths and both locale switches. Record run and evidence per destination. Merge the accepted main history into current develop via a normal reviewed sync PR with fresh CI. Check ancestry and preserve concurrent commits. A sync failure resumes only sync.

## Report

Lead with the outcome. Give the version, the main changes, and links to the GitHub release, both npm pages, the release PR and the workflow run. Name anything that was skipped or failed.
