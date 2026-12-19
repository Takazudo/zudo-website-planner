import { defineConfig } from "zfb/config";
import { zudoDoc } from "@takazudo/zudo-doc/config";

const DEMO_URL = "https://zudo-website-planner-demo.zudolab.dev/";

const introEn = `zudo-website-planner turns a sitemap that you or an AI agent prepared as JSON into an interactive site tree and sitemap canvas. Review the hierarchy, refine each page's specification and notes, then copy your changes back to the agent as structured JSON.

It runs as a local ZFB site while you edit, and builds to a static review site you can share. Reviewers can edit in their tab without changing your files when editing is enabled. There is no hosted AI service, crawler or cloud storage: your sitemap stays in your repository.`;

const introJa = `zudo-website-planner は、あなたや AI エージェントが JSON で用意したサイトマップを、操作できるサイトツリーとサイトマップキャンバスに変えます。階層を確認し、各ページの仕様やメモを詰め、その変更を構造化された JSON としてエージェントに戻せます。

編集中はローカルの ZFB サイトとして動き、編集内容がブラウザのタブ内に留まる共有用の静的サイトとしてビルドできます。AI サービスのホスティング、クロール、クラウド保存は含みません。サイトマップはリポジトリの中に残ります。`;

export default defineConfig(
  zudoDoc({
    siteName: "zudo-website-planner",
    siteDescription:
      "Plan websites with AI. Review them visually. Turn website research and planning into a structured sitemap, explore the hierarchy, refine page specifications, and bring your changes back to your AI agent.",
    siteUrl: "https://zudo-website-planner.zudolab.dev",
    trailingSlash: true,
    githubUrl: "https://github.com/Takazudo/zudo-website-planner",
    logo: "/img/logo.svg",
    headerBrand: { icon: "/img/brand/zwp-symbol.svg" },
    favicon: {
      svg: "/favicon.svg",
      ico: "/favicon.ico",
      png32: "/favicon-32x32.png",
      png16: "/favicon-16x16.png",
    },
    metaTags: {
      description: true,
      keywords: false,
      ogImage: "/img/social-card.png",
      ogSiteName: true,
      twitterCard: "summary_large_image",
    },
    home: {
      wide: true,
      introMarkdown: introEn,
      sections: [
        {
          type: "doc-cards",
          description: "New here? These pages take you from the idea to a working planner.",
          docs: [
            "getting-started/introduction",
            "getting-started/installation",
            "getting-started/first-project",
            "guides/prepare-sitemap-with-ai",
            "guides/copy-changes-to-ai",
            "reference/sitemap-json",
          ],
          locales: {
            ja: { description: "はじめての方へ。考え方から、動くプランナーまで順に読めるページです。" },
          },
        },
        { type: "site-tree", variant: "described" },
      ],
    },
    locales: {
      ja: {
        label: "JA",
        dir: "src/content/docs-ja",
        description:
          "AI と一緒にサイトを企画し、目で見て確かめる。調査や企画を構造化されたサイトマップにまとめ、階層をたどり、ページ仕様を詰めて、変更を AI エージェントに戻します。",
        introMarkdown: introJa,
      },
    },
    cjkFriendly: true,
    categoryIcons: {
      style: "rounded",
      bySlug: {
        "getting-started": "rocket",
        guides: "book-open",
        reference: "code",
        recipes: "workflow",
        development: "git-branch",
        changelog: "history",
      },
    },
    siteTreeNavSecondary: ["changelog"],
    sitemap: true,
    llmsTxt: true,
    sidebarResizer: true,
    sidebarToggle: true,
    tocToggle: true,
    imageEnlarge: true,
    dynamicPageTransition: true,
    chromeBindingsModule: "./src/chrome-bindings.tsx",
    footer: {
      links: [
        {
          title: "Docs",
          items: [
            { label: "Getting Started", href: "/docs/getting-started/" },
            { label: "Guides", href: "/docs/guides/" },
            { label: "Reference", href: "/docs/reference/" },
          ],
          locales: { ja: { title: "ドキュメント" } },
        },
        {
          title: "Project",
          items: [
            { label: "Live Demo", href: DEMO_URL, locales: { ja: { label: "ライブデモ" } } },
            { label: "GitHub", href: "https://github.com/Takazudo/zudo-website-planner" },
          ],
          locales: { ja: { title: "プロジェクト" } },
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Takazudo. MIT License. Built with <a href="https://github.com/zudolab/zudo-doc">zudo-doc</a>.`,
    },
    translations: {
      en: {
        "nav.overview": "Get Started",
        "nav.gettingStarted": "Getting Started",
        "nav.guides": "Guides",
        "nav.reference": "Reference",
        "nav.recipes": "Recipes",
        "nav.development": "Development",
      },
      ja: {
        "nav.overview": "はじめる",
        "nav.gettingStarted": "はじめに",
        "nav.guides": "ガイド",
        "nav.reference": "リファレンス",
        "nav.recipes": "レシピ",
        "nav.development": "開発",
      },
    },
    headerNav: [
      { label: "Getting Started", labelKey: "nav.gettingStarted", path: "/docs/getting-started", categoryMatch: "getting-started" },
      { label: "Guides", labelKey: "nav.guides", path: "/docs/guides", categoryMatch: "guides" },
      { label: "Reference", labelKey: "nav.reference", path: "/docs/reference", categoryMatch: "reference" },
      { label: "Recipes", labelKey: "nav.recipes", path: "/docs/recipes", categoryMatch: "recipes" },
      { label: "Development", labelKey: "nav.development", path: "/docs/development", categoryMatch: "development" },
      { label: "Changelog", path: "/docs/changelog", categoryMatch: "changelog" },
    ],
    headerRightItems: [
      { type: "component", component: "live-demo" },
      { type: "component", component: "github-link" },
      { type: "component", component: "theme-toggle" },
      { type: "component", component: "search" },
      { type: "component", component: "language-switcher" },
    ],
  }),
);
