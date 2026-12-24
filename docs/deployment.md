# デプロイ

2 つの静的サイトを Cloudflare Workers の静的アセットとして配信しています。main への push ごとに、GitHub Actions (`.github/workflows/ci.yml`) が検証済みの出力をそのままデプロイし、公開先を確認します。PR と手動実行ではデプロイしません。

| サイト       | URL                                            | Worker                      | 設定                       |
| ------------ | ---------------------------------------------- | --------------------------- | -------------------------- |
| ドキュメント | https://zudo-website-planner.zudolab.dev/      | `zudo-website-planner`      | `apps/docs/wrangler.jsonc` |
| 公開デモ     | https://zudo-website-planner-demo.zudolab.dev/ | `zudo-website-planner-demo` | `apps/demo/wrangler.jsonc` |

- 公開デモには、許可リストにあるファイルだけを出します (`scripts/prepare-public.mjs`)。開発用のファイルやローカル編集 API が混ざるのを防ぐためです。ドキュメントは多数のページと画像を配信するので、許可リストは使いません。
- `apps/docs` はルートの npm ワークスペースに入れず、独自の `package-lock.json` でインストールします。ルートの `node_modules` に巻き上げると、分離した `node_modules` から `@takazudo/zudo-doc` を解決できないためです。
- ドキュメントのページを消したり移したりするときは、`apps/docs/scripts/finalize-dist.mjs` に転送を加えます。

## Cloudflare 側の前提と担当

- カスタムドメインはダッシュボードで割り当てます (担当: Cloudflare アカウントの管理者)。`wrangler.jsonc` には routes を書かず、デプロイは DNS やドメイン設定を変更しません。CI のトークンに DNS の権限は不要です。
- `workers_dev` と `preview_urls` は無効です。公開先はカスタムドメインだけです。

## シークレット

リポジトリシークレットに次の 3 つが必要です。Worker ごとに別のトークンを使います。PR の実行には渡らず、デプロイのステップだけが使います。

| 名前                        | 内容                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`      | `zudo-website-planner` (ドキュメント) だけを編集できるトークン。`deploy-docs` が使う  |
| `CLOUDFLARE_DEMO_API_TOKEN` | `zudo-website-planner-demo` (公開デモ) だけを編集できるトークン。`deploy-demo` が使う |
| `CLOUDFLARE_ACCOUNT_ID`     | Worker のあるアカウント ID。両方のジョブで共通                                        |

トークンの期限が切れると、そのトークンを使うデプロイジョブが失敗します。期限前に同じ権限で再発行し、シークレットを更新してください。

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
