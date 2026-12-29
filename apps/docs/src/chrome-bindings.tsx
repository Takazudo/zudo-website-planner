import { defineChromeBindings } from "@takazudo/zudo-doc/chrome-bindings";

const DEMO_URL = "https://zudo-website-planner-demo.zudolab.dev/";
const demoLabel = (locale: string | undefined) => (locale === "ja" ? "ライブデモ" : "Live Demo");

export const chromeBindings = defineChromeBindings({
  sidebarsConfig: {
    "getting-started": { items: [], scopeRoot: "configured" },
    guides: { items: [], scopeRoot: "configured" },
    reference: { items: [], scopeRoot: "configured" },
    recipes: { items: [], scopeRoot: "configured" },
    development: { items: [], scopeRoot: "configured" },
    changelog: { items: [], scopeRoot: "configured" },
  },
  homeExtras: ({ locale }) => (
    <a href={DEMO_URL} class="text-fg underline hover:text-accent" target="_blank" rel="noopener">
      {locale === "ja" ? "ライブデモを開く" : "Open Live Demo"}
    </a>
  ),
  headerRightComponents: {
    // The hero and footer also link the demo, so the header item yields its
    // space to the product name on narrow screens.
    "live-demo": ({ lang }) => (
      <a
        href={DEMO_URL}
        target="_blank"
        rel="noopener"
        class="hidden sm:flex h-[40px] shrink-0 items-center px-hsp-sm text-small text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
      >
        {demoLabel(lang)}
      </a>
    ),
  },
});
