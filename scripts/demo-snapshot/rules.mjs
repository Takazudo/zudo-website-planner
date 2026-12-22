// Page classification, page types and icons for the Takazudo Modular demo snapshot.
// Paths are locale-relative: "/en/products/x/" is classified as "/products/x/".

/** Returns the page kind for a locale-relative path. */
export function kindOf(rel) {
  const table = [
    [/^\/$/, "home"],
    [/^\/products\/$/, "products"],
    [/^\/products\/page\/\d+\/$/, "products-page"],
    [/^\/products\/[^/]+\/$/, "product"],
    [/^\/brands\/$/, "brands"],
    [/^\/brands\/others\/$/, "brand"],
    [/^\/brands\/takazudo\/zudo-case\/$/, "zudo-case"],
    [/^\/brands\/takazudo\/zudo-case\/[^/]+\/$/, "case"],
    [/^\/brands\/takazudo\/zudo-rail\/$/, "zudo-rail"],
    [/^\/brands\/takazudo\/zudo-rail\/prices\/$/, "rail-prices"],
    [/^\/brands\/[^/]+\/$/, "brand"],
    [/^\/case-builder\/$/, "case-builder"],
    [/^\/guides\/$/, "guides"],
    [/^\/guides\/series\/$/, "series-index"],
    [/^\/guides\/series\/[^/]+\/$/, "series"],
    [/^\/guides\/archive\/$/, "archive"],
    [/^\/guides\/archive\/page\/\d+\/$/, "archive-page"],
    [/^\/guides\/[^/]+\/$/, "guide"],
    [/^\/notes\/$/, "notes"],
    [/^\/notes\/[^/]+\/$/, "note"],
    [/^\/categories\/[^/]+\/$/, "category"],
    [/^\/tags\/[^/]+\/$/, "tag"],
    [/^\/ref\/$/, "ref"],
    [/^\/metamodule-doc\/$/, "mm-doc"],
    [/^\/metamodule-doc\/[^/]+\/$/, "mm-doc-page"],
    [/^\/metamodule-ref\/$/, "mm-ref"],
    [/^\/zudo-web-synth\/$/, "web-synth"],
    [/^\/support\/$/, "support"],
    [/^\/support\/manuals\/$/, "manuals"],
    [/^\/s\/(warranty|reservation|airpay|tokushoho)\/$/, "support-page"],
    [/^\/s\/[^/]+\/$/, "static"],
    [/^\/contact\/$/, "contact"],
    [/^\/contact\/thanks\/$/, "contact-thanks"],
    [/^\/search\/$/, "search"],
    [/^\/sitemap\/$/, "sitemap"],
    [/^\/small-updates\/$/, "small-updates"],
    [/^\/small-updates\/[^/]+\/$/, "update"],
    [/^\/updates\/$/, "updates"],
    [/^\/updates\/[^/]+\/$/, "update"],
    [/^\/photos\/$/, "photos"],
    [/^\/photos\/tag\/[^/]+\/$/, "photo-tag"],
    [/^\/photos\/[^/]+\/$/, "photo"],
    [/^\/[^/]+\/thanks\/$/, "form-thanks"],
    [/^\/p4m\d+\/$/, "form"],
  ];
  return table.find(([pattern]) => pattern.test(rel))?.[1] ?? "other";
}

// Top-level order follows the production header navigation, then the remaining public sections.
export const ROOT_ORDER = [
  "/s/about/",
  "/products/",
  "/support/",
  "/brands/",
  "/notes/",
  "/guides/",
  "/ref/",
  "/search/",
  "/s/discord/",
  "/updates/",
  "/small-updates/",
  "/photos/",
  "/p4m2026/",
  "/sitemap/",
];

const JA = {
  home: "トップページ",
  products: "一覧ページ",
  "products-page": "ページ送り",
  product: "商品詳細",
  brands: "一覧ページ",
  brand: "ブランド",
  "zudo-case": "ブランド",
  case: "商品詳細",
  "zudo-rail": "ブランド",
  "rail-prices": "固定ページ",
  "case-builder": "ツール",
  guides: "一覧ページ",
  "series-index": "一覧ページ",
  series: "カテゴリ",
  archive: "一覧ページ",
  "archive-page": "ページ送り",
  guide: "ガイド記事",
  notes: "一覧ページ",
  note: "記事",
  category: "カテゴリ",
  tag: "タグ",
  ref: "カテゴリ",
  "mm-doc": "ドキュメント",
  "mm-doc-page": "ドキュメント",
  "mm-ref": "ツール",
  "web-synth": "ツール",
  support: "カテゴリ",
  manuals: "一覧ページ",
  "support-page": "固定ページ",
  static: "固定ページ",
  contact: "フォーム",
  "contact-thanks": "完了ページ",
  search: "検索",
  sitemap: "サイトマップ",
  "small-updates": "お知らせ",
  updates: "お知らせ",
  update: "お知らせ",
  photos: "一覧ページ",
  photo: "写真",
  "photo-tag": "タグ",
  form: "フォーム",
  "form-thanks": "完了ページ",
  alias: "別URL",
  other: "固定ページ",
};
const EN = {
  home: "Home",
  products: "Listing",
  "products-page": "Pagination",
  product: "Product",
  brands: "Listing",
  brand: "Brand",
  "zudo-case": "Brand",
  case: "Product",
  "zudo-rail": "Brand",
  "rail-prices": "Static page",
  "case-builder": "Tool",
  guides: "Listing",
  "series-index": "Listing",
  series: "Category",
  archive: "Listing",
  "archive-page": "Pagination",
  guide: "Guide",
  notes: "Listing",
  note: "Article",
  category: "Category",
  tag: "Tag",
  ref: "Category",
  "mm-doc": "Documentation",
  "mm-doc-page": "Documentation",
  "mm-ref": "Tool",
  "web-synth": "Tool",
  support: "Category",
  manuals: "Listing",
  "support-page": "Static page",
  static: "Static page",
  contact: "Form",
  "contact-thanks": "Confirmation",
  search: "Search",
  sitemap: "Sitemap",
  "small-updates": "Update",
  updates: "Update",
  update: "Update",
  photos: "Listing",
  photo: "Photo",
  "photo-tag": "Tag",
  form: "Form",
  "form-thanks": "Confirmation",
  alias: "Alias URL",
  other: "Static page",
};
export const PAGE_TYPES = { ja: JA, en: EN };

const STATIC_ICONS = {
  "/s/about/": "info",
  "/s/warranty/": "shield",
  "/s/reservation/": "calendar",
  "/s/airpay/": "credit-card",
  "/s/tokushoho/": "scale",
  "/s/discord/": "message",
};

const KIND_ICONS = {
  home: "home",
  products: "package",
  "products-page": "list-ordered",
  brands: "grid",
  brand: "store",
  "zudo-case": "box",
  case: "box",
  "zudo-rail": "ruler",
  "rail-prices": "calculator",
  "case-builder": "palette",
  guides: "book-open",
  "series-index": "library",
  series: "book",
  archive: "archive",
  "archive-page": "list-ordered",
  guide: "graduation-cap",
  notes: "newspaper",
  note: "pen",
  category: "folder",
  tag: "tag",
  ref: "library",
  "mm-doc": "book",
  "mm-doc-page": "file-text",
  "mm-ref": "dictionary",
  "web-synth": "knob",
  support: "life-ring",
  manuals: "book",
  contact: "mail",
  "contact-thanks": "success",
  search: "search",
  sitemap: "map",
  "small-updates": "bell",
  updates: "truck",
  update: "megaphone",
  photos: "gallery",
  photo: "camera",
  "photo-tag": "tag",
  form: "cart",
  "form-thanks": "success",
  alias: "link",
  other: "file-text",
};

// 凡例 of the demo projects. Warm colors are gaps to fill, cool colors are what a page has, and gray
// is generated pages, so the pages that need work stand out from the many that do not.
// The order here is the order in the legend, on the cards and on the number keys.
export const MARKS = [
  { id: "no-description", color: "red", label: { ja: "説明文なし", en: "No description" } },
  { id: "no-translation", color: "yellow", label: { ja: "英語版なし", en: "No Japanese version" } },
  { id: "custom-layout", color: "green", label: { ja: "独自レイアウト", en: "Custom layout" } },
  { id: "interactive", color: "blue", label: { ja: "ツール・フォーム", en: "Tool or form" } },
  { id: "video", color: "purple", label: { ja: "YouTube動画あり", en: "Has a YouTube video" } },
  { id: "generated-list", color: "gray", label: { ja: "自動生成の一覧", en: "Generated listing" } },
];

const CUSTOM_LAYOUT_KINDS = new Set(["home", "zudo-case", "zudo-rail", "rail-prices", "case-builder", "mm-ref", "web-synth", "form"]);
const INTERACTIVE_KINDS = new Set(["case-builder", "mm-ref", "web-synth", "search", "contact", "form"]);
const GENERATED_LIST_KINDS = new Set([
  "products",
  "products-page",
  "brands",
  "brand",
  "guides",
  "series-index",
  "series",
  "archive",
  "archive-page",
  "notes",
  "category",
  "tag",
  "manuals",
  "photos",
  "small-updates",
  "updates",
  "sitemap",
]);

/** Mark ids of a page, in legend order. */
export function marksFor({ kind, page, translated }) {
  // An alias is the canonical page under a second URL; marking it would count that page twice.
  if (kind === "alias") return [];
  const has = {
    "no-description": !page.description,
    "no-translation": !translated,
    "custom-layout": CUSTOM_LAYOUT_KINDS.has(kind),
    interactive: INTERACTIVE_KINDS.has(kind),
    video: Boolean(page.video),
    "generated-list": GENERATED_LIST_KINDS.has(kind),
  };
  return MARKS.filter(({ id }) => has[id]).map(({ id }) => id);
}

/** Rounded zudo-icons id chosen from the page's purpose. */
export function iconFor(kind, rel, title) {
  if (STATIC_ICONS[rel]) return STATIC_ICONS[rel];
  if (kind === "note" && /announce|news-vol|sale/.test(rel)) return "megaphone";
  if (kind === "product") {
    if (/ブランクパネル|blank|iromihon|panel|パネル/i.test(rel + " " + title)) return "square";
    if (/zudo-block|10box|ju-bako|case|ケース/i.test(rel + " " + title)) return "box";
    if (/cable|bus|ケーブル/i.test(rel + " " + title)) return "cable";
    if (/zudo-rail|rail|3u-to-1u/i.test(rel)) return "ruler";
    if (/sequencer|oxi-one|oxi-coral|oxi-e16|oxi-meta|oxi-pipe|cv16|n32b|s32/i.test(rel)) return "sequencer";
    if (/mixer|matrix|m3s|713/i.test(rel + " " + title)) return "mixer";
    if (/kit|diy/i.test(rel + " " + title)) return "hammer";
    return "synth";
  }
  return KIND_ICONS[kind] ?? "file-text";
}

// プロジェクトノート of the demo projects, the top-level body.
export const PROJECT_NOTES = {
  ja: `## このプロジェクトについて

[Takazudo Modular](https://takazudomodular.com/) の日本語サイトの公開ページを、1ページずつ表したサイトマップです。zudo-website-planner の公開デモとして使っています。

- 階層は、ナビゲーション、パンくず、URL をもとにしています。
- 色の意味はマップの「凡例」で確認できます。

## TODO

- [x] 公開ページをすべて載せる
- [x] ページにマークを付ける
- [ ] 「説明文なし」のページに説明文を書く
- [ ] 「英語版なし」のページを翻訳するか決める`,
  en: `## About this project

A sitemap of the English [Takazudo Modular](https://takazudomodular.com/) site, with one entry for each public page. It is the live demo of zudo-website-planner.

- The hierarchy follows the navigation, breadcrumbs and URLs.
- The legend (凡例) on the map explains the colors.

## TODO

- [x] Include every public page
- [x] Mark the pages
- [ ] Write descriptions for the "No description" pages
- [ ] Decide what to do with the "No Japanese version" pages`,
};
