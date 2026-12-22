# Contributing to zudo-website-planner

Thanks for helping. Bug reports, ideas and pull requests are welcome. The full guide is at <https://zudo-website-planner.zudolab.dev/docs/development/contributing/>.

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
```

Run the first four for every change, and the last two when the UI, ZFB integration, local API, CLI or initializer is affected. CI runs all of them. `npm run format:check` runs Prettier on non-Markdown files and `@takazudo/mdx-formatter` on `.md` and `.mdx`.

## Documentation

The docs app in `apps/docs` is installed separately. It needs Node.js 26.15 or later, which `mise.toml` already provides:

```sh
cd apps/docs
npm ci
npm run dev
```

English pages are in `src/content/docs/`, Japanese pages in `src/content/docs-ja/` with the same file names. `npm run build` fails on broken internal links.

## Commits and pull requests

- Branch from `main`, one topic per pull request, and a new branch name for each.
- Write commit messages in Conventional Commits style with an optional scope, for example `feat(tree): ...`, `fix(map): ...`, `test(e2e): ...`, `docs: ...`.
- Add or update tests with behavior changes. Update the template docs in `packages/create-zudo-website-planner/template/` when the data format or the agent workflow changes.
- Describe what changed and how you verified it. Add screenshots for visible UI changes.
- Pull requests are merged with regular merge commits.

## Reporting issues

Open an issue at <https://github.com/Takazudo/zudo-website-planner/issues> with where it happens (demo, `npm run dev` or a static build), versions (commit, Node.js, OS, browser), steps to reproduce, and the validator output or console error. Use synthetic sitemap data only. For a suspected security problem, do not post details publicly; open an issue naming the affected area and ask how to share details.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
