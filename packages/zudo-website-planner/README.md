# @takazudo/zudo-website-planner

Plan websites with AI, and review them visually. An AI agent writes your sitemap as JSON, and this package shows it as an interactive site tree and canvas in the browser, where people check it, edit it and pass changes back to the agent.

The interface and the command line messages are in Japanese. The documentation is in English and Japanese.

- Documentation: https://zudo-website-planner.zudolab.dev/
- Live demo: https://zudo-website-planner-demo.zudolab.dev/
- Changelog: https://zudo-website-planner.zudolab.dev/docs/changelog/

## Getting started

You need Node.js 24 or later. Create a project instead of installing this package by hand:

```sh
npm create @takazudo/zudo-website-planner@latest my-plan
cd my-plan
npm install
npm run dev
```

Then ask your AI agent to read `AGENTS.md` and prepare the sitemap in `planner/sitemap.json`. See [Your first project](https://zudo-website-planner.zudolab.dev/docs/getting-started/first-project/).

## Commands

Run these in the project:

| Command                             | What it does                                                            |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `npx zudo-website-planner validate` | Checks the project files and reports every problem with its location.   |
| `npx zudo-website-planner icons`    | Lists the icon IDs that a page can use.                                 |

Options and exit codes are in the [CLI reference](https://zudo-website-planner.zudolab.dev/docs/reference/cli/).

## 日本語

AI エージェントが JSON で書いたサイトマップを、ブラウザーでサイトツリーとマップとして確認、編集するための Web サイト企画ツールです。画面と CLI のメッセージは日本語です。

上のコマンドでプロジェクトを作り、AI エージェントに `AGENTS.md` を読ませて始めてください。

- ドキュメント: https://zudo-website-planner.zudolab.dev/ja/
- 公開デモ: https://zudo-website-planner-demo.zudolab.dev/
- 変更履歴: https://zudo-website-planner.zudolab.dev/ja/docs/changelog/

## License

[MIT](https://github.com/Takazudo/zudo-website-planner/blob/main/LICENSE)
