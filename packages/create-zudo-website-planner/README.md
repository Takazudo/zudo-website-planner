# @takazudo/create-zudo-website-planner

[zudo-website-planner](https://github.com/Takazudo/zudo-website-planner) のプロジェクトを作成する initializer です。作成されたプロジェクトは、AIエージェントがサイトマップを作成・更新し、人がブラウザで確認・調整できる構成になっています。

## 使い方

Node.js 24 以上が必要です。npm 公開前は[ローカルでパックしたファイルから作成する手順](https://zudo-website-planner.zudolab.dev/ja/docs/getting-started/first-project/)を使ってください。以下のレジストリ経由のコマンドは両パッケージの公開後に使えます。

```sh
npm create @takazudo/zudo-website-planner@latest my-plan
# または
npx @takazudo/create-zudo-website-planner my-plan
```

Takazudo Modular の公開サンプル（25ページ）とガイドのサンプル（10ページ）で始める場合:

```sh
npm create @takazudo/zudo-website-planner@latest my-plan -- --sample zzmod
```

作成後:

```sh
cd my-plan
npm install
npm run dev        # ローカル編集
npm run validate   # サイトマップの検証
npm run build      # 閲覧用の静的サイト
```

## オプション

| オプション                 | 内容                                                           |
| -------------------------- | -------------------------------------------------------------- |
| `[ディレクトリ]`           | 作成先。既定は `zudo-website-planner`。                        |
| `--sample <minimal/zzmod>` | 初期データ。既定は `minimal`。                                 |
| `--force`                  | 空でないディレクトリでも、まだないファイルだけを書き込みます。 |
| `-h`, `--help`             | ヘルプを表示します。                                           |
| `-v`, `--version`          | バージョンを表示します。                                       |

対話的な質問はありません。

## 既存のファイルの扱い

既存のファイルは上書きも削除もしません。

- `--force` なしで、書き込むファイルと同じ名前のものが1つでもあれば、一覧を表示して何も書き込まずに終了します（終了コード 1）。
- `--force` では、まだないファイルだけを書き込み、スキップしたファイルを表示します。`package.json` がすでにある場合は変更せず、追加すべき `scripts` と `dependencies` を表示します。
- 作成先がファイルの場合は終了します。

## 作成されるもの

`planner/sitemap.json`（サイトマップ）、`planner.config.json`（アプリの設定）、`AGENTS.md` と `.agents/skills/plan-sitemap/SKILL.md`（AIエージェント向けの指示）、`docs/`（データ形式、作り方、アイコン ID、変更 JSON の反映手順）、`schema/sitemap.schema.json`、ZFB のページと設定。

## ライセンス

MIT
