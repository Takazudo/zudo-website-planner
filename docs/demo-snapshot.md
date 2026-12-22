# 公開デモのデータ (Takazudo Modular)

公開デモ (`apps/demo`) は、本番サイト https://takazudomodular.com/ の公開ページをすべて 1 ページずつ表したプロジェクトを載せています。`npm create` の `--sample zzmod` は 25 ページの軽いサンプルのままで、このデータとは別物です。

| プロジェクト               | ファイル                  | 内容                                                       |
| -------------------------- | ------------------------- | ---------------------------------------------------------- |
| Takazudo Modular / 日本語  | `planner/sitemap.json`    | 日本語サイトの全公開ページ (既定のプロジェクト)            |
| Takazudo Modular / English | `planner/sitemap-en.json` | 英語サイトの全公開ページ。日本語版の翻訳ではなく実際の構成 |
| Takazudo Modular / ガイド  | `planner/guides.json`     | ガイド記事に絞った小さな例                                 |

件数、セクション別の内訳、sitemap.xml 外の公開ページ、除外したパスとその理由は [apps/demo/snapshot/coverage.md](../apps/demo/snapshot/coverage.md) にあります。

## 更新手順

通常の開発、CI、本番ビルドはコミット済みの JSON だけを使い、ネットワークにも zzmod にもアクセスしません。本番サイトの内容を取り込み直すときだけ次を実行します。

```sh
npm run demo:snapshot:crawl   # 本番サイトを巡回して apps/demo/snapshot/inventory.json を更新
npm run demo:snapshot         # inventory.json から 2 つのプロジェクトと coverage.md を生成
npm run demo:snapshot:check   # 生成結果がコミット済みのファイルと一致するか確認
```

- 巡回 (`scripts/demo-snapshot/crawl.mjs`) は sitemap.xml、人向けのサイトマップ、sitemap.xml から意図的に外されている公開ページ (検索、サイトマップ、お問い合わせ完了、ちいさなお知らせ) を起点に内部リンクをたどります。保存するのはパス、ステータス、タイトル、見出し、meta description、パンくず、canonical、hreflang、YouTube 動画の埋め込みの有無だけです。本文や画像は保存しません。
- 除外するパス (`/api/`、`/member/`、`/dev/`、別サイトをプロキシする `/pj/`、テスト用ページなど) は `scripts/demo-snapshot/policy.mjs` にあり、リクエスト自体を送りません。
- 生成 (`scripts/demo-snapshot/generate.mjs`) は決定的です。同じ inventory と既存ファイルからは常に同じ出力になります。
- 既存ページは同じパスにある限り id、ノート (body)、ステータスや担当者などの編集用プロパティを引き継ぎます。生成側が持つのはタイトル、ラベル、アイコン、ページ種別、参照元などのプロパティです。
- sitemap.xml の URL が 1 つでも表せない場合、生成は失敗します。
- プロジェクトノート (トップレベルの body) は `scripts/demo-snapshot/rules.mjs` の `PROJECT_NOTES` に言語ごとに書きます。生成のたびに上書きされるので、デモの JSON を直接編集しないでください。

## 構成の決め方

階層は本番のナビゲーション、パンくず、URL から作ります (`scripts/demo-snapshot/rules.mjs`)。

- トップ直下はヘッダーナビの順 (About、商品、サポート、ブランド、記事、ガイド、リファレンス、検索、Discord)、続いて入荷情報、ちいさなお知らせ、写真、フォーム、サイトマップ。
- 商品一覧 → ページ送りと各商品。ブランドはパンくずの親なので `brand` / `brandUrl` プロパティで表します。
- ブランド → Takazudo Modular → zudo-case → 各ケース、zudo-rail → 価格一覧。canonical が別 URL を指す zudo-case の旧 URL は、正規ページの下に「別URL」として置きます。
- ガイド → シリーズ一覧 → 各シリーズ → 各回、ガイド → アーカイブ → ページ送り。シリーズと同じ名前のカテゴリページはそのシリーズの下に置きます。
- 記事一覧 → カテゴリ → 記事 (パンくずどおり)。
- タグには一覧ページがないため、サイト横断の入口である検索ページの下にまとめます。
- サポート → 保証・予約・支払い・特商法・マニュアル・お問い合わせ → 送信完了。
- 単一の親で表せない関係は、パンくずの親 (`breadcrumbUrl`)、他言語版 (`alternateUrl`)、正規 URL (`canonicalUrl`)、sitemap.xml 掲載の有無 (`inSitemapXml`) で残します。

アイコンは zudo-icons の rounded ファミリーから、ページの目的に合わせて選びます。

## マーク (凡例)

凡例と各ページのマークは `scripts/demo-snapshot/rules.mjs` の `MARKS` と `marksFor` が inventory から決めます。ページ数は coverage.md にあります。生成のたびに上書きされるので、デモの JSON を直接編集せず、このルールを変更してください。

| 色  | マーク           | 付ける条件                                                               |
| --- | ---------------- | ------------------------------------------------------------------------ |
| 赤  | 説明文なし       | meta description がない                                                  |
| 黄  | 英語版なし       | hreflang の指す英語ページがない (英語版プロジェクトでは日本語版の有無)   |
| 緑  | 独自レイアウト   | トップ、zudo-case、zudo-rail、ツールなど、共通テンプレートを使わない     |
| 青  | ツール・フォーム | 検索、ケースビルダー、お問い合わせなど、入力や操作が目的                 |
| 紫  | YouTube動画あり  | YouTube 動画を埋め込んでいる (リンクだけのページは含めない)              |
| 灰  | 自動生成の一覧   | 商品、ブランド、シリーズ、カテゴリ、タグなど、データから作られる一覧     |

暖色は不足、寒色はページにあるもの、灰色は個別に作らないページという使い分けです。どのページにも使われないマークは凡例に載せません。別 URL のページは正規ページと重複するため、マークを付けません。
