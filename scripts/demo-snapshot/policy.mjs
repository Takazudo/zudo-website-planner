// Shared crawl policy for the public Takazudo Modular demo snapshot.
export const ORIGIN = "https://takazudomodular.com";

// Never requested or represented. Each prefix maps to the reason reported in coverage.md.
export const EXCLUDED_PREFIXES = {
  "/api/": "JSON/SSR endpoints, not pages",
  "/member/": "private member area",
  "/dev/": "development-only routes",
  "/pj/": "separate project sites reverse-proxied from other origins",
  "/zfb-hello/": "framework smoke-test route",
  "/test-wsynth-engine/": "test fixture",
  "/guides/test-pick-cover/": "test fixture",
  "/en/guides/test-pick-cover/": "test fixture",
  "/notes/test-web-synth-embed/": "test fixture",
  "/en/notes/test-web-synth-embed/": "test fixture",
  "/cdn-cgi/": "Cloudflare infrastructure",
};

// Public routes that sitemap.xml deliberately omits (zzmod scripts/lib/sitemap-audit-helpers.mjs)
// or that are rendered on demand, so they are seeded explicitly.
export const SEED_PATHS = [
  "/",
  "/en/",
  "/sitemap/",
  "/en/sitemap/",
  "/search/",
  "/en/search/",
  "/contact/thanks/",
  "/en/contact/thanks/",
  "/small-updates/",
  "/updates/",
  "/products/page/2/",
  "/en/products/page/2/",
];

const ASSET = /\.(?:xml|json|txt|png|jpe?g|webp|gif|svg|avif|ico|pdf|zip|css|js|mjs|map|woff2?|mp3|mp4|wav|webm)$/i;

/** Returns a site-relative, trailing-slash path for internal URLs, otherwise undefined. */
export function normalizePath(href) {
  let url;
  try {
    url = new URL(href, ORIGIN + "/");
  } catch {
    return undefined;
  }
  if (url.origin !== ORIGIN) return undefined;
  let path = url.pathname;
  try {
    path = decodeURI(path);
  } catch {
    /* keep encoded */
  }
  if (!ASSET.test(path) && !path.endsWith("/")) path += "/";
  return path;
}

export function excludedReason(path) {
  for (const [prefix, reason] of Object.entries(EXCLUDED_PREFIXES)) if (path === prefix || path.startsWith(prefix)) return reason;
  return undefined;
}

export function isPagePath(path) {
  return typeof path === "string" && path.startsWith("/") && !ASSET.test(path) && !excludedReason(path);
}

// zudolab/zzmod main revision whose routes, sitemap exclusions and navigation were cross-checked
// against the crawl. zzmod is private and never needed to run these scripts.
export const ZZMOD_REVISION = "8ed8576b83a66734736f73227576db272fcf4334";

// zzmod main route templates checked by hand that had no public instance at retrieval. If the
// crawl later finds instances they are represented automatically like any other page.
export const EMPTY_ROUTE_TEMPLATES = {
  "/small-updates/[id]/": "rendered on demand; no detail entry was linked from /small-updates/",
  "/photos/tag/[tag]/": "no photo carried a tag, so no tag page was linked",
  "/en/photos/tag/[tag]/": "no photo carried a tag, so no tag page was linked",
  "/tags/, /en/tags/, /categories/, /en/categories/": "no index page exists; tag and category pages are reached from content links",
  "/en/metamodule-doc/, /en/zudo-web-synth/, /en/updates/, /en/small-updates/, /en/p4m2026/":
    "Japanese-only; the English Reference page links to the Japanese pages",
};

/** Whether the page plays a YouTube video. Links to YouTube, such as the one in the footer, do not count. */
export const embedsVideo = (html) => /youtube(?:-nocookie)?\.com\/embed\//.test(html);
