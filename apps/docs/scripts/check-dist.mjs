// Checks the built documentation in dist/: required files, EN/JA parity,
// category icon artwork, internal links and assets, and page metadata.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const SITE = "https://zudo-website-planner.zudolab.dev";
const DEMO = "https://zudo-website-planner-demo.zudolab.dev/";
const SOCIAL_CARD = "img/social-card.png";
const SOCIAL_IMAGE = `${SITE}/${SOCIAL_CARD}`;
const SOCIAL_WIDTH = 1200;
const SOCIAL_HEIGHT = 630;
const ICONS = { "getting-started": "rocket", guides: "book-open", reference: "code", recipes: "workflow", development: "git-branch" };

const errors = [];
const fail = (message) => errors.push(message);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory()
      ? walk(path)
      : [
          relative(dir === dist ? dist : dist, path)
            .split(sep)
            .join("/"),
        ];
  });
}
const listUnder = (base) => (existsSync(base) ? walk(base).map((f) => relative(base, join(dist, f)).split(sep).join("/")) : []);

const files = walk(dist);
const fileSet = new Set(files);
const read = (f) => readFileSync(join(dist, f), "utf8");

for (const f of [
  "index.html",
  "ja/index.html",
  "404.html",
  "sitemap.xml",
  "robots.txt",
  "llms.txt",
  "ja/llms.txt",
  "search-index.json",
  "favicon.svg",
  "favicon.ico",
  "img/logo.svg",
  SOCIAL_CARD,
  "schema/sitemap-v2.schema.json",
  "_headers",
  "_redirects",
  ".assetsignore",
]) {
  if (!fileSet.has(f)) fail(`missing required file: ${f}`);
}

if (fileSet.has(SOCIAL_CARD)) {
  const png = readFileSync(join(dist, SOCIAL_CARD));
  if (
    png.length < 33 ||
    !png.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) ||
    png.readUInt32BE(8) !== 13 ||
    png.toString("ascii", 12, 16) !== "IHDR"
  ) {
    fail(`${SOCIAL_CARD}: invalid PNG header`);
  } else if (png.readUInt32BE(16) !== SOCIAL_WIDTH || png.readUInt32BE(20) !== SOCIAL_HEIGHT) {
    fail(`${SOCIAL_CARD}: expected ${SOCIAL_WIDTH} × ${SOCIAL_HEIGHT} PNG`);
  }
  if (!png.equals(readFileSync(join(root, "public", SOCIAL_CARD)))) {
    fail(`${SOCIAL_CARD}: built image differs from the public source`);
  }
}

// Source and output locale parity.
const srcEn = listUnder(join(root, "src/content/docs"))
  .filter((f) => f.endsWith(".mdx"))
  .sort();
const srcJa = listUnder(join(root, "src/content/docs-ja"))
  .filter((f) => f.endsWith(".mdx"))
  .sort();
for (const f of srcEn) if (!srcJa.includes(f)) fail(`docs-ja is missing ${f}`);
for (const f of srcJa) if (!srcEn.includes(f)) fail(`docs (en) is missing ${f}`);
const outEn = files.filter((f) => f.startsWith("docs/") && f.endsWith("index.html")).map((f) => f.slice(5));
const outJa = new Set(files.filter((f) => f.startsWith("ja/docs/") && f.endsWith("index.html")).map((f) => f.slice(8)));
for (const f of outEn) if (!outJa.has(f)) fail(`no Japanese page for /docs/${f}`);
if (outEn.length !== outJa.size) fail(`page counts differ: en ${outEn.length}, ja ${outJa.size}`);

// Category icons: real SVG artwork referenced from both home pages.
for (const [slug, id] of Object.entries(ICONS)) {
  const svg = `_zd/category-icons/rounded/${id}.svg`;
  if (!fileSet.has(svg) || !/<svg[\s\S]*<path/.test(read(svg))) fail(`category icon artwork missing: ${svg} (${slug})`);
  for (const home of ["index.html", "ja/index.html"]) {
    if (fileSet.has(home) && !read(home).includes(`/${svg}`)) fail(`${home} does not use the ${slug} icon`);
  }
}

// Home pages: docs, not the planner, with the live demo link.
for (const home of ["index.html", "ja/index.html"]) {
  if (!fileSet.has(home)) continue;
  const html = read(home);
  if (html.includes("zwp-boot")) fail(`${home} contains the planner boot payload`);
  if (!html.includes(DEMO)) fail(`${home} has no live demo link`);
}

// Internal links, assets and metadata in every HTML page.
const attr = /\s(?:href|src)=(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
const metaAttribute = /\s([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
const socialMetadata = [
  ["property", "og:image", SOCIAL_IMAGE],
  ["property", "og:image:width", String(SOCIAL_WIDTH)],
  ["property", "og:image:height", String(SOCIAL_HEIGHT)],
  ["name", "twitter:image", SOCIAL_IMAGE],
  ["name", "twitter:card", "summary_large_image"],
];
const resolves = (path) => {
  const clean = decodeURI(path.split(/[?#]/)[0]).replace(/^\//, "");
  if (clean === "") return fileSet.has("index.html");
  if (clean.endsWith("/")) return fileSet.has(`${clean}index.html`);
  return fileSet.has(clean) || fileSet.has(`${clean}/index.html`);
};
let pages = 0;
let links = 0;
for (const f of files.filter((f) => f.endsWith(".html"))) {
  pages++;
  const html = read(f);
  for (const m of html.matchAll(attr)) {
    const url = m[1] ?? m[2] ?? m[3];
    if (!url.startsWith("/") || url.startsWith("//")) continue;
    links++;
    if (!resolves(url)) fail(`${f}: broken internal reference ${url}`);
  }
  if (f === "404.html") continue;
  const canonical = html.match(/<link[^>]*\srel=(?:"?canonical"?)[^>]*>/)?.[0] ?? "";
  const href = canonical.match(/href=(?:"([^"]*)"|([^\s>]+))/);
  const expected = `${SITE}/${f.replace(/index\.html$/, "")}`;
  if (!href) fail(`${f}: no canonical link`);
  else if ((href[1] ?? href[2]) !== expected) fail(`${f}: canonical ${href[1] ?? href[2]} != ${expected}`);
  if (!/<meta[^>]*name=(?:"?description"?)[^>]*>/.test(html)) fail(`${f}: no meta description`);
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";
  const meta = [...head.matchAll(/<meta\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi)].map(([tag]) =>
    Object.fromEntries(
      [...tag.matchAll(metaAttribute)].map(([, key, double, single, bare]) => [key.toLowerCase(), double ?? single ?? bare]),
    ),
  );
  for (const [key, field, expectedValue] of socialMetadata) {
    const matches = meta.filter((tag) => tag[key] === field);
    if (matches.length !== 1 || matches[0].content !== expectedValue) {
      fail(`${f}: expected one ${field} with content "${expectedValue}"`);
    }
  }
}

const search = JSON.parse(read("search-index.json"));
for (const prefix of ["", "ja/"]) {
  for (const slug of ["changelog", "changelog/unreleased", "reference/v1-migration"]) {
    const path = `/${prefix}docs/${slug}/`;
    if (!fileSet.has(`${path.slice(1)}index.html`)) fail(`missing page: ${path}`);
    if (!search.some((entry) => entry.url === path)) fail(`missing search entry: ${path}`);
    for (const file of ["sitemap.xml", `${prefix}llms.txt`]) {
      if (!read(file).includes(SITE + path + (file.endsWith(".xml") ? "</loc>" : ")"))) fail(`${file} missing ${path}`);
    }
  }
}
const entries = Array.isArray(search) ? search.length : Object.keys(search).length;
if (entries < 40) fail(`search index has only ${entries} entries`);

if (errors.length) {
  for (const e of errors) console.error(`✗ ${e}`);
  console.error(`\n${errors.length} problem(s) in apps/docs/dist`);
  process.exit(1);
}
console.log(
  `docs dist OK: ${pages} HTML pages, ${links} internal references, ${outEn.length} doc pages per locale, ${Object.keys(ICONS).length} category icons, search entries ${entries}`,
);
