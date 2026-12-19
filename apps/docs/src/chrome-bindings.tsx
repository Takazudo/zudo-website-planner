import { defineChromeBindings } from "@takazudo/zudo-doc/chrome-bindings";

const DEMO_URL = "https://zudo-website-planner-demo.zudolab.dev/";

export const chromeBindings = defineChromeBindings({
  homeExtras: ({ locale }) => (
    <a href={DEMO_URL} class="text-fg underline hover:text-accent" target="_blank" rel="noopener">
      {locale === "ja" ? "ライブデモを開く" : "Open Live Demo"}
    </a>
  ),
});
