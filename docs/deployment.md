# デプロイ

このリポジトリから 2 つの静的サイトを Cloudflare Workers の静的アセットとして配信しています。どちらも main への push ごとに GitHub Actions (`.github/workflows/ci.yml`) が検証済みの出力をデプロイします。

| サイト       | URL                                            | Worker                      | 設定                       | 出力                    |
| ------------ | ---------------------------------------------- | --------------------------- | -------------------------- | ----------------------- |
| ドキュメント | https://zudo-website-planner.zudolab.dev/      | `zudo-website-planner`      | `apps/docs/wrangler.jsonc` | `apps/docs/dist`        |
| 公開デモ     | https://zudo-website-planner-demo.zudolab.dev/ | `zudo-website-planner-demo` | `apps/demo/wrangler.jsonc` | `apps/demo/public-dist` |

`zudo-website-planner` の Worker は以前は公開デモを配信していました。#14 でデモを `zudo-website-planner-demo` に移し、元のホスト名をドキュメントに切り替えました。

## 流れ

1. `verify` ジョブ (`mise.toml` の Node 26.15.0) が整形チェック、型チェック、テスト、`npm run build:public`、ドキュメント内の JSON 例の検証 (`npm run check:docs-examples`)、Wrangler のドライラン、E2E、パック済みパッケージでの初期化テストを実行し、`apps/demo/public-dist` を `demo-dist-<SHA>` として保存します。
2. `verify-docs` ジョブ (同じく `mise.toml` の Node 26.15.0) が `apps/docs` で `npm ci`、`npm run build`、`npm run check:dist`、Wrangler のドライランを実行し、`apps/docs/dist` を `docs-dist-<SHA>` として保存します。
3. main への push では、両方の検証が通った後に `deploy-demo` と `deploy-docs` が同じ SHA のアーティファクトをそれぞれの Worker にデプロイします。PR と手動実行 (`workflow_dispatch`) ではデプロイしません。
4. デプロイジョブはそれぞれ `production-deploy-demo` / `production-deploy` の並行制御で直列に動きます。実行時点で main の先頭が別の SHA に進んでいれば、古い実行はデプロイせず、新しい実行に任せます。
5. デプロイ後のスモークテスト:
   - ドキュメント: トップが 200 でデモへのリンクを含み、`zwp-boot` を含まない。主要ページ、検索インデックス、sitemap.xml が 200。存在しない URL が 404。
   - デモ: トップが 200 で `zwp-boot` を含む。`/__zwp/api/session`、`/__zfb/routes.json`、`/planner/sitemap.json` が 200 にならない。`X-Content-Type-Options` ヘッダーがある。

## 公開デモの出力

`scripts/prepare-public.mjs` は `apps/demo/dist` から `index.html` と `assets/*.js|css` だけを `apps/demo/public-dist` にコピーし、セキュリティヘッダーの `_headers` を書き出します。開発用のファイル、ローカル編集 API、参照アーカイブは含まれません。

## ドキュメントの出力

`apps/docs` は zudo-doc 17 (Node >=26.15) のサイトで、ルートの npm ワークスペースには含めず、独自の `package-lock.json` でインストールします。ルートの `node_modules` に巻き上げると、zfb 9.2.0 のビルドが分離した `node_modules` から `@takazudo/zudo-doc` を解決できないためです。`@takazudo/zudo-doc` 17.1.1 と 18.0.0 は `@takazudo/zfb` の peer を `^9.2.0` に固定しているため、ドキュメントサイトは zudo-doc が zfb 10 を受け入れるまで 9.2.0 のままです。Node.js のバージョンはリポジトリ直下の `mise.toml` が正本です。プランナーのパッケージは引き続き Node >=24 です。

`npm run build` は次を行います。

- `prebuild`: `packages/zudo-website-planner/schema/sitemap.schema.json` を `$id` の URL (`/schema/sitemap-v2.schema.json`) に置く
- `zfb build --strict-broken`: 内部リンク切れでビルド失敗
- `postbuild`: `dist/_headers` (セキュリティヘッダー) と `dist/.assetsignore` (`__zfb` を除外) を書き出す

ドキュメントには、デモの狭い許可リストは適用しません。ネストしたページ、検索インデックス、SVG のカテゴリーアイコン、画像、llms.txt などをすべて配信します。存在しない URL は `404.html` (`not_found_handling: "404-page"`) が返ります。

## Cloudflare 側の前提と担当

- カスタムドメインはダッシュボードで割り当てます (担当: Cloudflare アカウントの管理者)。`wrangler.jsonc` には routes を書かず、デプロイは DNS やドメイン設定を変更しません。CI のトークンに DNS の権限は不要です。
- `workers_dev` と `preview_urls` は無効です。公開先はカスタムドメインだけです。
- ワークフロー、ビルド、スモークテストの変更はこのリポジトリの PR で行います。

## シークレット

リポジトリシークレットに次の 3 つが必要です。Worker ごとに別のトークンを使います。PR の実行には渡らず、デプロイのステップだけが使います。

| 名前                        | 内容                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`      | `zudo-website-planner` (ドキュメント) だけを編集できるトークン。`deploy-docs` が使う  |
| `CLOUDFLARE_DEMO_API_TOKEN` | `zudo-website-planner-demo` (公開デモ) だけを編集できるトークン。`deploy-demo` が使う |
| `CLOUDFLARE_ACCOUNT_ID`     | Worker のあるアカウント ID                                                            |

`CLOUDFLARE_ACCOUNT_ID` は両方のジョブで共通です。トークンの期限が切れると、そのトークンを使うデプロイジョブが失敗します。期限前に同じ権限で再発行し、シークレットを更新してください。

## ロールバック

Cloudflare は Worker ごとに過去のバージョンを保持しています。直前の状態に戻すには次のどちらかを使います。

- ダッシュボード: Workers & Pages → 対象の Worker → Deployments で、戻したいバージョンを選んで Rollback。
- CLI (権限のあるトークンで):

  ```sh
  cd apps/docs   # デモは apps/demo
  npx wrangler deployments list
  npx wrangler rollback <VERSION_ID> --message "rollback: <理由>"
  ```

ロールバックは main を変えません。原因を修正するコミット (または revert) を main に入れると、次のデプロイで再び main と一致します。ロールバック中に別の main の実行がデプロイしないよう、必要なら修正が入るまで main への merge を止めてください。

## ローカルでの確認

```sh
# デモ (mise.toml の Node 26.15.0)
npm run build:public
cd apps/demo && npx wrangler deploy --dry-run

# ドキュメント (mise.toml の Node 26.15.0)
cd apps/docs
npm ci
npm run build
npm run check:dist
npx wrangler deploy --dry-run
```

本番の確認:

```sh
curl -sI https://zudo-website-planner.zudolab.dev/ | head -1
curl -s https://zudo-website-planner-demo.zudolab.dev/ | grep -c 'id="zwp-boot"'
```
