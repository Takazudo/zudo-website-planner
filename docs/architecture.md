# アーキテクチャ

zudo-website-planner は、サイトマップのデータモデルと、それを表示・編集する ZFB アプリケーションで構成されます。ここでは開発者向けに、パッケージの境界と主要な決定事項を説明します。

## パッケージ構成

| パス                                   | パッケージ                              | 役割                                                                                                           |
| -------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `packages/zudo-website-planner`        | `@takazudo/zudo-website-planner`        | データモデル、検証、プランナーUI、ZFB プリセットとプラグイン、CLI                                              |
| `packages/create-zudo-website-planner` | `@takazudo/create-zudo-website-planner` | `npm create` 用の initializer とプロジェクトテンプレート                                                       |
| `apps/demo`                            | 非公開                                  | Takazudo Modular の全公開ページを使った公開デモ。生成されるプロジェクトと同じ構成 ([データ](demo-snapshot.md)) |

1つのランタイムパッケージにまとめたのは、モデル・UI・ZFB 統合が常に同じバージョンで動く必要があるためです。サブパスでモジュールの境界を分けています。

| サブパス                       | 内容                                                                                    | 実行環境                                      |
| ------------------------------ | --------------------------------------------------------------------------------------- | --------------------------------------------- |
| `./model`                      | 型、`validateProject`、JSON 変換、v1 変換、ページ編集、プロパティ定義の変更、changes-v1 | Node とブラウザ（DOM 不要）                   |
| `./config`                     | `planner.config.json` の型と正規化                                                      | Node とブラウザ                               |
| `./app`                        | `PlannerApp` アイランド（`"use client"`）                                               | ブラウザ                                      |
| `./page`                       | `PlannerHead`、`PlannerBoot`、`PlannerLoading`（サーバー描画用）                        | ZFB のページ描画                              |
| `./preset`                     | `plannerPreset()`。プラグインと zudo-wind のトークンを登録                              | ZFB の設定評価（Node 組み込みモジュールなし） |
| `./styles.css`                 | CSS エントリ。利用側の `styles/global.css` から `@import`                               | ZFB の CSS パイプライン                       |
| `./schema/sitemap.schema.json` | 構造用の JSON Schema                                                                    | 任意                                          |

## ZFB との統合

- ページは利用側の `pages/index.tsx` にあり、`<Island ssrFallback>` で `PlannerApp` を包みます。アプリ全体がクライアントで描画されます。
- `plannerPreset()` は `definePreset` でプラグイン（`dist/zfb/zfb-plugin.js`）を登録し、zudo-wind のトークンとパッケージのソースルート（`dist/app`）を宣言します。
- プラグインの `setup` は仮想モジュール `virtual:zudo-website-planner/boot` を登録します。中身はアプリ設定、zudo-icons から生成したアイコンカタログ、UI 用アイコン、そしてビルド時のみプロジェクトデータです。ページはこれを `<script type="application/json" id="zwp-boot">` として埋め込みます。
- `zfb dev` のときだけ `devMiddleware` がローカル API（`/__zwp/api`）を登録します。`zfb build` の出力には API もセッション値も含まれません。

## 実行環境と権限

閲覧/編集モードと、ローカル/公開環境は独立した2つの軸です。

|                    | ローカル（`zfb dev`）               | 公開（静的ビルド）             |
| ------------------ | ----------------------------------- | ------------------------------ |
| 初期モード         | `localMode`（既定 `edit`）          | `publishedMode`（既定 `read`） |
| 編集の保存先       | ローカル API 経由でファイルへ       | タブ内のみ。差分を書き出す     |
| `allowEdit: false` | 編集モードなし、書き込み API も拒否 | 編集モードなし                 |

### 編集 API の接続元

ZFB の開発ミドルウェアは接続元アドレスを渡さないため、編集 API は Host・Origin・Sec-Fetch-Site とセッションで要求を検証し、接続元の制限は開発サーバーをループバック (`--host 127.0.0.1`) で起動することに頼っています。テンプレートとデモはこの設定で起動します。`--host 0.0.0.0` などで LAN に公開すると、ヘッダーを偽装できるクライアントから書き込めるため、その使い方はサポートしません。ZFB が接続元アドレスを提供すれば、API 側でも確認を加えられます。

## アプリケーションの状態

`src/app/state/store.ts` の `PlannerStore` がアプリ全体の状態を持ちます。zudo-react にはコンテキストがないため、ストアは props で渡します。

- プロジェクトごとに不変のベースラインと作業コピーを持ちます。公開環境の変更一覧はこの2つの比較から生成します。
- 編集は `commitPage` と `commitSettings` を通ります。どちらも新しいプロジェクトを作って全体を検証し、失敗した場合は元のデータを変えずにエラーを返します。
- 保存は `PersistenceAdapter` に委ねます。ローカルではファイルへの書き込みキュー、公開環境では何もしません。
- 確定前の Markdown 下書きは `drafts` に別管理し、確定済みの変更と区別します。

UI の各領域は自分のディレクトリと CSS ファイルを持ちます。

| ディレクトリ           | 内容                                                                         | CSS                        |
| ---------------------- | ---------------------------------------------------------------------------- | -------------------------- |
| `commands/`            | コマンドパレット、コマンドの登録                                             | `palette.css`              |
| `shell/`               | ヘッダー、パネル配置、テーマ、モード切替                                     | `shell.css`                |
| `tree/`                | サイトツリー、検索、件数、枝の絞り込み表示                                   | `tree.css`                 |
| `map/`                 | サイトマップのキャンバス、レイアウト、ミニマップ、表示設定                   | `map.css`                  |
| `details/`             | ページ詳細、プロパティ、プロパティ定義、アイコン選択、ドックとフローティング | `details.css`、`float.css` |
| `editor/`、`markdown/` | zudo-editor、Markdown の安全な描画、ユーザー設定                             | `editor.css`               |
| `data/`                | 保存状態、変更一覧、データダイアログ、永続化                                 | `dialogs.css`              |

## CSS

zudo-css-wisdom の方針に沿って、トークンを3層に分けています（`styles/tokens.css`）。

1. パレット（`--zwp-palette-*`）。生の値。コンポーネントからは直接使いません。
2. セマンティック（`--zwp-color-*`、`--zwp-space-*`、`--zwp-text-*`、`--zwp-shadow-*` など）。ダークテーマは `:root[data-theme="dark"]` でここだけを上書きします。
3. コンポーネント（`--zwp-header-height`、`--zwp-node-width-default` など）。

角の丸みは既定で 0 です。押せるものだけを丸くし、`border-radius` は `styles/shape.css` だけに書きます。モーダルダイアログの枠は `.zwp-dialog` の 1 種類です。

これらの決まりは `npm run lint:css` で検査します。`@takazudo/zudo-design-token-lint` が色と `z-index` の生の値を、stylelint が角の丸み、文字、余白、影の生の値を検出します。どのトークンを選ぶかは `.claude/skills/l-design-system/` にまとめています。

カスケードレイヤーは `zwp-tokens → zwp-base → zwp-components → zwp-state` の順です。zudo-wind のユーティリティはレイヤー外に出力されるため、ユーティリティを付けた要素ではユーティリティが優先されます。zudo-wind のトークンはセマンティックトークンを参照するため、テーマ切替は CSS だけで完結します。
