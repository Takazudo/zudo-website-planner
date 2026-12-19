<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/docs/public/img/brand/zwp-lockup-white.svg">
    <img src="apps/docs/public/img/brand/zwp-lockup.svg" alt="zudo-website-planner" width="451" height="64">
  </picture>
</p>

# zudo-website-planner

Plan websites with AI. Review them visually. A website planning tool that turns an AI-prepared sitemap into an interactive site tree and sitemap canvas. English documentation: https://zudo-website-planner.zudolab.dev/

AIエージェントが調査・設計したサイトマップを、人が視覚的に確認・議論・調整するためのWebサイト企画ツールです。

- ドキュメント: https://zudo-website-planner.zudolab.dev/ (英語) / https://zudo-website-planner.zudolab.dev/ja/ (日本語)
- 公開デモ: https://zudo-website-planner-demo.zudolab.dev/ (閲覧モードで起動。タブ内で編集し、変更を AI 向け JSON としてコピーできます)
- ZFB と zudo-react / zudo-wind で作られた静的サイトとして動きます。

## 新しい企画プロジェクトを作る

npm パッケージ (`@takazudo/zudo-website-planner`、`@takazudo/create-zudo-website-planner`) はまだ公開していません。公開前は、このリポジトリを clone して `npm ci` と `npm run dev` でデモを動かすか、[ドキュメントの手順](https://zudo-website-planner.zudolab.dev/ja/docs/getting-started/first-project/)に沿ってパックしたパッケージからプロジェクトを作れます。公開後は次のコマンドで作成します。

```sh
npm create @takazudo/zudo-website-planner@latest my-plan
cd my-plan
npm install
npm run dev       # ローカル編集 (http://127.0.0.1)
npm run validate  # planner/sitemap.json の検証
npm run build     # 閲覧用の静的サイトを出力
```

`--sample zzmod` を付けると、25ページの zzmod サンプルと10ページのガイドサンプルが入ります (公開デモの全ページ版とは別の軽いサンプルです)。既存のファイルは上書きしません。生成されたプロジェクトには、AI エージェント向けの `AGENTS.md`、`.agents/skills/plan-sitemap/SKILL.md`、スキーマ、アイコン ID 一覧が含まれます。

## リポジトリ構成

| パス                                   | 内容                                                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `packages/zudo-website-planner`        | アプリ本体、データモデル、スキーマ、ZFB プリセット、`zudo-website-planner` CLI (`validate`, `icons`) |
| `packages/create-zudo-website-planner` | `npm create` 用の初期化パッケージとテンプレート                                                      |
| `apps/demo`                            | 公開デモ。Takazudo Modular の全公開ページ ([データの作り方](docs/demo-snapshot.md))                  |
| `apps/docs`                            | ドキュメントサイト (zudo-doc、英語と日本語。Node 26.15、独自の package-lock.json)                    |
| `docs/`                                | [アーキテクチャ](docs/architecture.md)、[デプロイ](docs/deployment.md)、[リリース](docs/release.md)  |

## 開発

```sh
mise install              # mise.toml の Node.js 26.15.0 を入れる
npm ci
npm run dev               # デモをローカル編集モードで起動
npm run typecheck
npm test
npm run test:e2e          # Playwright による画面テスト
npm run test:packed-init  # パックした成果物で初期化から編集までを確認
npm run build:public      # 公開用の出力を apps/demo/public-dist に作成
npm run check:docs-examples  # ドキュメント内の JSON 例を検証 (build:package の後)

# ドキュメントサイト (mise の Node 26.15.0)
cd apps/docs && npm ci && npm run dev
```

コントリビュートの方法は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。

## ライセンス

MIT
