# 公開デモのデプロイ

公開デモ https://zudo-website-planner.zudolab.dev/ は、main への push ごとに GitHub Actions (`.github/workflows/ci.yml`) から Cloudflare Workers の静的アセットとして配信されます。

## 流れ

1. `verify` ジョブが整形チェック、型チェック、テスト、`npm run build:public` を実行します。
2. `scripts/prepare-public.mjs` は `apps/demo/dist` から `index.html` と `assets/*.js|css` だけを `apps/demo/public-dist` にコピーします。開発用のファイル、ローカル編集 API、参照アーカイブは含まれません。
3. main では検証済みの出力をその SHA のアーティファクトとして保存し、`deploy` ジョブが同じアーティファクトをデプロイします。
4. `deploy` は `production-deploy` の並行制御で直列に動きます。実行時点で main の先頭が別の SHA に進んでいれば、古い実行はデプロイを行わず、新しい実行に任せます。
5. デプロイ後に本番URLが 200 を返し、起動データを含むことを確認します。

## Cloudflare 側の前提

- Worker 名: `zudo-website-planner` (`apps/demo/wrangler.jsonc`)
- カスタムドメインはダッシュボードで設定済みです。`wrangler.jsonc` には routes を書かず、デプロイは DNS やドメイン設定を変更しません。
- `workers_dev` と `preview_urls` は無効です。公開先はカスタムドメインだけです。

## 移行期間: デモ専用 Worker

ドキュメントサイトへの切り替え (#14) に向けて、同じ検証済み出力を新しい Worker `zudo-website-planner-demo` (`apps/demo/wrangler.demo.jsonc`) にも `deploy-demo` ジョブでデプロイしています。

- 既存の Worker `zudo-website-planner` は引き続きデモを配信します。
- `zudo-website-planner-demo.zudolab.dev` はダッシュボードで割り当てます。割り当て前は確認ステップが通知を出すだけで、実行は失敗しません。
- トークンが新しい Worker を編集できない場合は `deploy-demo` だけが失敗し、既存のデプロイには影響しません。

## シークレット

リポジトリシークレットに次の2つが必要です。PR の実行には渡りません。

| 名前                    | 内容                                           |
| ----------------------- | ---------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | 対象の Worker だけに限定した編集権限のトークン |
| `CLOUDFLARE_ACCOUNT_ID` | Worker のあるアカウント ID                     |

トークンの期限が切れると `deploy` ジョブが失敗します。期限前に同じ権限で再発行し、シークレットを更新してください。

## ローカルでの確認

```sh
npm run build:public
cd apps/demo && npx wrangler deploy --dry-run
npx wrangler deploy --dry-run --config wrangler.demo.jsonc
```
