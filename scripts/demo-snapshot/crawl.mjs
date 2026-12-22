#!/usr/bin/env node
// Refreshes apps/demo/snapshot/inventory.json from the public Takazudo Modular website.
// Only public page metadata is kept: path, status, title, heading, meta description,
// breadcrumb trail, language, whether a YouTube video is embedded and the internal links that make the route discoverable.
//
//   NODE_USE_ENV_PROXY=1 node scripts/demo-snapshot/crawl.mjs [--concurrency 6] [--limit 3000]
//
// The crawl starts from sitemap.xml, the two human-readable sitemaps and known public
// routes that sitemap.xml deliberately omits, then follows internal links. Paths under
// EXCLUDED_PREFIXES are never requested; see docs/demo-snapshot.md for the reasons.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EXCLUDED_PREFIXES, ORIGIN, SEED_PATHS, embedsVideo, isPagePath, normalizePath } from "./policy.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const output = join(root, "apps/demo/snapshot/inventory.json");

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 ? Number(args[index + 1]) : fallback;
};
const concurrency = option("--concurrency", 6);
const limit = option("--limit", 3000);

const decode = (text) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
const clean = (html) =>
  decode(html.replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/** Parses the attributes of one start tag; production HTML is minified with unquoted values. */
function attrs(tag) {
  const out = {};
  for (const [, name, raw] of tag.replace(/^<\w+|\/?>$/g, "").matchAll(/([^\s=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+))?/g))
    out[name.toLowerCase()] = raw === undefined ? "" : decode(raw.replace(/^["']|["']$/g, ""));
  return out;
}
const tags = (html, name) => (html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? []).map(attrs);

function metaContent(html, attr, name) {
  const value = tags(html, "meta").find((tag) => tag[attr]?.toLowerCase() === name)?.content;
  return value ? clean(value) : undefined;
}

function breadcrumbs(html) {
  for (const [, json] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try {
      data = JSON.parse(json);
    } catch {
      continue;
    }
    for (const item of [data, ...(Array.isArray(data?.["@graph"]) ? data["@graph"] : [])].flat()) {
      if (item?.["@type"] !== "BreadcrumbList" || !Array.isArray(item.itemListElement)) continue;
      return item.itemListElement
        .map((entry) => {
          const url = entry.item?.["@id"] ?? entry.item ?? entry.url;
          const path = typeof url === "string" ? normalizePath(url) : undefined;
          return { name: clean(String(entry.name ?? entry.item?.name ?? "")), ...(path ? { path } : {}) };
        })
        .filter((entry) => entry.name);
    }
  }
  return undefined;
}

function links(html) {
  const found = new Set();
  for (const { href } of tags(html, "a")) {
    if (!href || href.startsWith("#")) continue;
    const path = normalizePath(href);
    if (path && isPagePath(path)) found.add(path);
  }
  return [...found].sort();
}

async function request(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(ORIGIN + path, { redirect: "manual", headers: { "user-agent": "zudo-website-planner-demo-snapshot" } });
      const location = response.headers.get("location");
      const type = response.headers.get("content-type") ?? "";
      const html = type.includes("text/html") ? await response.text() : "";
      if (!html) await response.body?.cancel();
      return { status: response.status, location, html };
    } catch (error) {
      if (attempt >= 4) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    }
  }
}

async function sitemapPaths() {
  const response = await fetch(`${ORIGIN}/sitemap.xml`);
  if (!response.ok) throw new Error(`sitemap.xml answered ${response.status}`);
  const paths = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => normalizePath(decode(match[1].trim())));
  if (!paths.length) throw new Error("sitemap.xml lists no URLs");
  return paths;
}

const xmlPaths = await sitemapPaths();
const queue = [...new Set([...xmlPaths, ...SEED_PATHS])];
const seen = new Set(queue);
const pages = {};
const via = new Map();
let active = 0;

async function visit(path) {
  const { status, location, html } = await request(path);
  const page = { status, ...(via.has(path) ? { via: via.get(path) } : {}) };
  if (location) {
    page.redirect = normalizePath(new URL(location, ORIGIN + path).href) ?? location;
    if (isPagePath(page.redirect) && !seen.has(page.redirect)) {
      seen.add(page.redirect);
      via.set(page.redirect, path);
      queue.push(page.redirect);
    }
  }
  if (status === 200 && html) {
    page.lang = tags(html, "html")[0]?.lang;
    page.title = clean(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
    page.h1 = clean(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "") || undefined;
    page.description = metaContent(html, "name", "description") || metaContent(html, "property", "og:description");
    const href = tags(html, "link").find((tag) => tag.rel === "canonical")?.href;
    if (href) page.canonical = normalizePath(href) ?? href;
    const alternates = Object.fromEntries(
      tags(html, "link")
        .filter((tag) => tag.rel === "alternate" && tag.hreflang && tag.hreflang !== "x-default" && tag.href)
        .map((tag) => [tag.hreflang, normalizePath(tag.href) ?? tag.href]),
    );
    if (Object.keys(alternates).length) page.alternates = alternates;
    const robots = metaContent(html, "name", "robots");
    if (robots) page.robots = robots;
    if (embedsVideo(html)) page.video = true;
    page.breadcrumbs = breadcrumbs(html);
    for (const link of links(html)) {
      if (!seen.has(link) && seen.size < limit) {
        seen.add(link);
        via.set(link, path);
        queue.push(link);
      }
    }
  }
  pages[path] = page;
}

await new Promise((resolve, reject) => {
  const pump = () => {
    if (!queue.length && !active) return resolve();
    while (active < concurrency && queue.length) {
      const path = queue.shift();
      active++;
      visit(path)
        .then(() => {
          active--;
          const done = Object.keys(pages).length;
          if (done % 50 === 0) console.error(`${done} fetched, ${queue.length} queued`);
          pump();
        })
        .catch(reject);
    }
  };
  pump();
});

const sorted = Object.fromEntries(
  Object.keys(pages)
    .sort()
    .map((path) => [path, pages[path]]),
);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  JSON.stringify(
    {
      origin: ORIGIN,
      retrievedAt: new Date().toISOString(),
      excludedPrefixes: EXCLUDED_PREFIXES,
      sitemapXml: [...xmlPaths].sort(),
      pages: sorted,
    },
    null,
    1,
  ) + "\n",
);
console.error(`wrote ${Object.keys(sorted).length} paths to ${output}`);
