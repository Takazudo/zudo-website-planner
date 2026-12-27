# Contributing to zudo-website-planner

Thanks for helping. Bug reports, ideas and pull requests are welcome. How to work on each part of the repository is described under [Development](https://zudo-website-planner.zudolab.dev/docs/development/).

## Set up

Requires Node.js 24 or later. Local development and CI take the Node.js version from `mise.toml` (currently 26.15.0). Install [mise](https://mise.jdx.dev/) and run `mise install` before `npm ci`.

```sh
git clone https://github.com/Takazudo/zudo-website-planner.git
cd zudo-website-planner
mise install
npm ci
npm run dev   # demo in local edit mode on 127.0.0.1
```

`npm run dev` writes edits to `apps/demo/planner/*.json`. Revert those before committing unless the sample data is what you are changing (the template copy in `packages/create-zudo-website-planner/template/_variants/zzmod/` must stay identical).

## Run the checks

```sh
npm run format:check
npm run lint:css
npm run typecheck
npm test
npm run test:e2e          # needs: npx playwright install chromium
npm run test:packed-init  # packs both packages; needs network access

# documentation or examples
npm ci --prefix apps/docs
npm run build:package && npm run check:docs-examples
npm --prefix apps/docs run check
npm run docs:build        # includes check:dist
```

Run the first four for every change, the end-to-end and packed tests when the UI, ZFB integration, local API, CLI or initializer is affected, and the last group when the documentation is. CI runs the same checks. [Testing](https://zudo-website-planner.zudolab.dev/docs/development/testing/) explains which test a change needs. `npm run format:check` runs Prettier on non-Markdown files and `@takazudo/mdx-formatter` on `.md` and `.mdx`.

## Documentation

The docs app in `apps/docs` is installed separately. It needs Node.js 26.15 or later, which `mise.toml` already provides:

```sh
cd apps/docs
npm ci
npm run dev
```

English pages are in `src/content/docs/`, Japanese pages in `src/content/docs-ja/` with the same file names. Change both, including the changelog's Unreleased page when the change affects users or contributors. `npm run build` fails on broken internal links.

## Commits and pull requests

- For anything larger than a small fix, open an issue first so the approach can be agreed before you write code.
- Branch from and target `develop` (use `main` until develop exists). Reserve `main` for release PRs after cutover. Use one topic per pull request, and a new branch name for each.
- Write commit messages in Conventional Commits style with an optional scope, for example `feat(tree): ...`, `fix(map): ...`, `test(e2e): ...`, `docs: ...`.
- Add or update tests with behavior changes. Update the template docs in `packages/create-zudo-website-planner/template/` when the data format or the agent workflow changes.
- Describe what changed and how you verified it. Add screenshots for visible UI changes.
- Pull requests are merged with regular merge commits.

## Reporting issues

Open an issue at <https://github.com/Takazudo/zudo-website-planner/issues> with:

- Where it happens: the live demo, `npm run dev` or a static build, and whether the planner was in 「閲覧」 (Read) or 「編集」 (Edit) mode.
- Versions: commit or package version, Node.js, operating system and browser.
- Steps to reproduce, and what you expected instead.
- A minimal project file, if the data matters. Use synthetic data; never paste private client plans.
- The full `validate` output or the browser console error. The CLI and the UI print Japanese messages; paste them as they are.
- For a problem with an AI agent's output, the agent you used, the prompt and the input. The planner does not run the agent.

For a feature request, describe the planning problem you are trying to solve rather than only the UI you have in mind.

For a suspected security problem, for example around the local editing API, do not post details publicly. Open an issue that names only the affected area and ask how to share details.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
