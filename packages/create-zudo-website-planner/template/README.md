# zudo-website-planner プロジェクト

AIエージェントが作成したサイトマップを、ブラウザで視覚的に確認・議論・調整するためのプロジェクトです。[zudo-website-planner](https://github.com/Takazudo/zudo-website-planner) と [ZFB](https://www.npmjs.com/package/@takazudo/zfb) で動きます。

## セットアップ

Node.js 24 以上が必要です。ランタイムの npm 公開前は、下の `npm install` の代わりに[ローカルの tarball を指定してインストール](https://zudo-website-planner.zudolab.dev/ja/docs/getting-started/first-project/)してください。

```sh
npm install
npm run dev
```

`npm run dev` を実行したら http://127.0.0.1:3000/ を開きます。

開発サーバーはこのコンピューターからだけ接続できる 127.0.0.1 で起動します。編集 API はファイルを書き換えるため、`--host 0.0.0.0` などで LAN に公開しないでください。他の人に見せるときは `npm run build` の静的出力を使います。

## コマンド

| コマンド           | 内容                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------- |
| `npm run dev`      | ローカルで開きます。編集はそのままプロジェクトファイルに保存されます。                             |
| `npm run build`    | 閲覧用の静的サイトを `dist/` に出力します。編集用の API は含まれません。                           |
| `npm run preview`  | `npm run build` の出力をローカルで確認します。                                                     |
| `npm run validate` | `planner.config.json` の全プロジェクトを検証します。`npm run validate -- 別のファイル.json` も可。 |
| `npm run icons`    | `icon` に使える ID を表示します。`npm run icons -- --json` で JSON を出力します。                  |

## ファイル構成

| パス                                 | 内容                                                                             |
| ------------------------------------ | -------------------------------------------------------------------------------- |
| `planner/sitemap.json`               | サイトマップの正本。                                                             |
| `planner.config.json`                | アプリの設定（編集の許可、初期モード、アイコン、エディター、プロジェクト一覧）。 |
| `AGENTS.md`                          | AIエージェント向けの指示。                                                       |
| `.agents/skills/plan-sitemap`        | サイトマップ作成のスキル。                                                       |
| `docs/`                              | データ形式、作り方、アイコン ID、変更 JSON の反映手順。                          |
| `schema/sitemap.schema.json`         | 構造用の JSON Schema（エディターの補完用）。                                     |
| `pages/`、`styles/`、`zfb.config.ts` | ZFB のページと設定。通常は変更不要です。                                         |

## データの規則

- 形式は `version: 2`。ルートは1つで、各ページに一意の `id`、正式な `title`、`/` で始まる一意の `path` が必要です。
- 同じページはツリーの1か所だけに置きます。`id` は名前の変更や移動でも変えません。
- 自由記述は `body`（Markdown）に、構造化した情報は `props`（キーと値の配列）に書きます。プロパティの型や選択肢、必須はプロジェクトの `settings` で定義します。
- `icon` には zudo-icons の ID だけを使います（`docs/icon-ids.json`）。
- 上限は 500 ページ、12 階層です。

詳しくは `docs/node-spec.md` と `docs/authoring.md` を参照してください。

## 編集モード

閲覧／編集のモードと、ローカル／公開の環境は別の軸です。

|                    | ローカル（`npm run dev`）      | 公開（`npm run build` の出力）       |
| ------------------ | ------------------------------ | ------------------------------------ |
| 初期モード         | `localMode`（既定 `edit`）     | `publishedMode`（既定 `read`）       |
| 編集の保存先       | プロジェクトファイル           | そのタブだけ。変更を JSON で書き出す |
| `allowEdit: false` | 編集モードなし。書き込みも拒否 | 編集モードなし                       |

ローカルではノート、プロパティ、アイコン、プロパティ定義の変更をファイルに保存します。ページの追加や移動、`title` や `path` の変更は JSON で行います（AIエージェントに依頼するか、データ画面で JSON を読み込みます）。

## 変更 JSON の反映

公開したサイトで試した編集は、ヘッダーの「変更」から「AIに渡す変更をコピー」で、指示と変更 JSON（`zudo-website-planner/changes-v1`）をまとめてコピーできます。これを AIエージェントに渡すと、`before` が現在の内容と一致する場合だけ `planner/sitemap.json` に反映されます。手順は `docs/applying-changes.md` にあります。

## AIエージェントと使う

エージェントには `AGENTS.md` を読ませてください（Claude Code は `CLAUDE.md` から読み込みます）。作業の最後に `npm run validate` を実行させ、結果を確認します。
