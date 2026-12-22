#!/usr/bin/env node
// Builds the public demo projects from apps/demo/snapshot/inventory.json:
//   apps/demo/planner/sitemap.json     Takazudo Modular / 日本語
//   apps/demo/planner/sitemap-en.json  Takazudo Modular / English
//   apps/demo/snapshot/coverage.md     source inventory vs demo coverage report
//
//   npm run build:package && node scripts/demo-snapshot/generate.mjs [--check]
//
// Deterministic: the same inventory and existing project files always give the same output.
// Ids, notes (body) and editorial props of pages already in a project file are kept when the
// page still exists at the same path, so curated planning data survives a refresh.
// --check fails instead of writing when an output file would change.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ID_PATTERN, MAX_DEPTH, MAX_PAGES, validateProject } from "@takazudo/zudo-website-planner/model";
import { subjects } from "@takazudo/zudo-icons/metadata";
import { EMPTY_ROUTE_TEMPLATES, EXCLUDED_PREFIXES, ZZMOD_REVISION, excludedReason } from "./policy.mjs";
import { iconFor, kindOf, MARKS, marksFor, PAGE_TYPES, PROJECT_NOTES, ROOT_ORDER } from "./rules.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const check = process.argv.includes("--check");
const inventoryFile = join(root, "apps/demo/snapshot/inventory.json");
const inventory = JSON.parse(readFileSync(inventoryFile, "utf8"));
const iconIds = new Set(subjects.map((subject) => subject.id));

const LOCALES = {
  ja: {
    file: "apps/demo/planner/sitemap.json",
    name: "Takazudo Modular / 日本語",
    prefix: "",
    idPrefix: "",
    labels: {
      pageType: "ページ種別",
      status: "ステータス",
      prototypeUrl: "プロトタイプURL",
      sourceUrl: "参照元",
      description: "説明",
      brand: "ブランド",
      brandUrl: "ブランドページ",
      series: "シリーズ",
      episode: "エピソード",
      category: "カテゴリ",
      breadcrumbUrl: "パンくずの親",
      canonicalUrl: "正規URL",
      alternateUrl: "他言語版",
      inSitemapXml: "sitemap.xml掲載",
      owner: "担当者",
      priority: "優先度",
      reviewed: "確認済み",
    },
    status: ["未着手", "検討中", "レビュー中", "確定"],
  },
  en: {
    file: "apps/demo/planner/sitemap-en.json",
    name: "Takazudo Modular / English",
    prefix: "/en",
    idPrefix: "en-",
    labels: {
      pageType: "Page type",
      status: "Status",
      prototypeUrl: "Prototype URL",
      sourceUrl: "Source",
      description: "Description",
      brand: "Brand",
      brandUrl: "Brand page",
      series: "Series",
      episode: "Episode",
      category: "Category",
      breadcrumbUrl: "Breadcrumb parent",
      canonicalUrl: "Canonical URL",
      alternateUrl: "Other language",
      inSitemapXml: "In sitemap.xml",
      owner: "Owner",
      priority: "Priority",
      reviewed: "Reviewed",
    },
    status: ["Not started", "Considering", "In review", "Final"],
  },
};

// Props this script owns; everything else on an existing page is editorial and kept.
const GENERATED_PROPS = [
  "pageType",
  "sourceUrl",
  "description",
  "brand",
  "brandUrl",
  "series",
  "episode",
  "category",
  "breadcrumbUrl",
  "canonicalUrl",
  "alternateUrl",
  "inSitemapXml",
];
const PROP_TYPES = {
  pageType: "select",
  status: "select",
  prototypeUrl: "url",
  sourceUrl: "url",
  description: "text",
  brand: "text",
  brandUrl: "url",
  series: "text",
  episode: "number",
  category: "text",
  breadcrumbUrl: "url",
  canonicalUrl: "url",
  alternateUrl: "url",
  inSitemapXml: "boolean",
  owner: "text",
  priority: "number",
  reviewed: "boolean",
};
const DESCRIPTION_LIMIT = 160;
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/u;

const inXml = new Set(inventory.sitemapXml);
const url = (path) => inventory.origin + encodeURI(path);
const stripSite = (text) =>
  text
    .replace(/\s*[|\-–]\s*Takazudo Modular\s*$/u, "")
    .replace(/^Takazudo Modular\s*-\s*/u, "")
    .trim();
const clip = (text, limit) => (text.length > limit ? text.slice(0, limit - 1).trimEnd() + "…" : text);
const compare = (a, b) => a.localeCompare(b, "ja", { numeric: true, sensitivity: "base" });

function readPrevious(file) {
  const full = join(root, file);
  if (!existsSync(full)) return new Map();
  const byPath = new Map();
  const visit = (node) => {
    byPath.set(node.path, node);
    (node.children ?? []).forEach(visit);
  };
  visit(JSON.parse(readFileSync(full, "utf8")).root);
  return byPath;
}

function localePages(locale) {
  const { prefix } = LOCALES[locale];
  return Object.entries(inventory.pages)
    .filter(([path, page]) => page.status === 200 && !excludedReason(path))
    .filter(([path]) => (prefix ? path === prefix + "/" || path.startsWith(prefix + "/") : !path.startsWith("/en/")))
    .map(([path, page]) => ({ path, rel: prefix ? path.slice(prefix.length) || "/" : path, page }));
}

function buildProject(locale) {
  const config = LOCALES[locale];
  const { prefix, labels } = config;
  const previous = readPrevious(config.file);
  const pages = localePages(locale);
  const byRel = new Map(pages.map((entry) => [entry.rel, entry]));
  const has = (rel) => byRel.has(rel);
  const full = (rel) => (prefix ? prefix + rel : rel);

  // Page title without the site suffix; bilingual "English / 日本語" headings keep the locale half.
  const titleOf = ({ page, rel }) => {
    if (rel === "/") return locale === "ja" ? "トップページ" : "Home";
    const title = stripSite(page.title || page.h1 || rel);
    const halves = (page.h1 ?? "").split(" / ");
    if (locale === "ja" && !JAPANESE.test(title) && halves.length === 2 && JAPANESE.test(halves[1])) return halves[1];
    return title;
  };

  // A served URL whose canonical is another page of this locale is an alias of that page.
  const canonicalRel = ({ page, path }) =>
    page.canonical && page.canonical !== path && page.canonical.startsWith(prefix + "/")
      ? prefix
        ? page.canonical.slice(prefix.length)
        : page.canonical
      : undefined;
  const kinds = new Map(
    pages.map((entry) => [entry.rel, canonicalRel(entry) && byRel.has(canonicalRel(entry)) ? "alias" : kindOf(entry.rel)]),
  );
  const breadcrumbParent = ({ page }) => {
    const trail = page.breadcrumbs ?? [];
    const parent = trail.at(-2)?.path;
    return parent && parent.startsWith(prefix + "/") ? (prefix ? parent.slice(prefix.length) : parent) : undefined;
  };

  const parentOf = (entry) => {
    const { rel } = entry;
    const kind = kinds.get(rel);
    const crumb = breadcrumbParent(entry);
    const slug = rel.split("/").filter(Boolean).at(-1);
    const candidates = {
      home: [],
      alias: [canonicalRel(entry)],
      product: ["/products/"],
      "products-page": ["/products/"],
      brand: ["/brands/"],
      "zudo-case": ["/brands/takazudo/"],
      "zudo-rail": ["/brands/takazudo/"],
      case: ["/brands/takazudo/zudo-case/"],
      "rail-prices": ["/brands/takazudo/zudo-rail/"],
      "case-builder": ["/brands/takazudo/zudo-case/", "/brands/takazudo/", "/"],
      "series-index": ["/guides/"],
      series: ["/guides/series/"],
      archive: ["/guides/"],
      "archive-page": ["/guides/archive/"],
      guide: [crumb && crumb.startsWith("/guides/series/") ? crumb : undefined, "/guides/"],
      note: [crumb && crumb.startsWith("/categories/") ? crumb : undefined, "/notes/"],
      category: [`/guides/series/${slug}/`, "/notes/"],
      tag: ["/search/"],
      "mm-doc": ["/ref/"],
      "mm-doc-page": ["/metamodule-doc/"],
      "mm-ref": ["/ref/"],
      "web-synth": ["/ref/"],
      manuals: ["/support/"],
      "support-page": ["/support/"],
      contact: ["/support/"],
      "contact-thanks": ["/contact/"],
      update: ["/updates/"],
      photo: ["/photos/"],
      "form-thanks": [rel.replace(/[^/]+\/$/, "")],
    }[kind] ?? ["/"];
    for (const candidate of candidates) if (candidate && candidate !== rel && has(candidate)) return candidate;
    // Fallback: nearest existing path ancestor, then home.
    const parts = rel.split("/").filter(Boolean);
    for (let i = parts.length - 1; i > 0; i--) {
      const ancestor = "/" + parts.slice(0, i).join("/") + "/";
      if (has(ancestor)) return ancestor;
    }
    return rel === "/" ? undefined : "/";
  };

  const brandOf = (entry) => {
    const trail = entry.page.breadcrumbs ?? [];
    const brand = trail.find((crumb) => crumb.path && /^(\/en)?\/brands\/[^/]+\/$/.test(crumb.path) && crumb.path !== full("/brands/"));
    return brand;
  };

  // Reserve every kept id first so a new page's generated id never takes a curated one.
  const keptIds = new Map();
  const ids = new Set();
  for (const { path } of pages) {
    const id = previous.get(path)?.id;
    if (id && ID_PATTERN.test(id) && !ids.has(id)) {
      keptIds.set(path, id);
      ids.add(id);
    }
  }
  const usedIds = new Map();
  const nodes = new Map();
  for (const entry of pages) {
    const { rel, path, page } = entry;
    const kind = kinds.get(rel);
    const prev = previous.get(path);
    let id = keptIds.get(path);
    if (!id) {
      const base =
        config.idPrefix +
        (rel === "/"
          ? "home"
          : rel
              .split("/")
              .filter(Boolean)
              .join("-")
              .replace(/[^A-Za-z0-9_-]/g, "_"));
      id = base;
      for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    }
    ids.add(id);
    usedIds.set(path, id);

    const title = titleOf(entry);
    // Short tree label: the shortest of the breadcrumb name, a monolingual h1 inside the title and
    // the title without a "Brand:"/"サポート:" style prefix.
    const candidates = [
      page.breadcrumbs?.at(-1)?.name,
      page.h1 && !page.h1.includes(" / ") && title.includes(page.h1) ? page.h1 : undefined,
    ];
    if (["product", "brand", "static", "support-page", "case"].includes(kind) && /^[^:：]{1,24}[:：]\s*\S/u.test(title))
      candidates.push(title.replace(/^[^:：]{1,24}[:：]\s*/u, ""));
    const label =
      rel === "/"
        ? undefined
        : candidates
            .map((text) => text && stripSite(text))
            .filter((text) => text && text.length >= 2 && text.length < title.length)
            .sort((a, b) => a.length - b.length)[0];

    const generated = {};
    generated.pageType = PAGE_TYPES[locale][kind] ?? PAGE_TYPES[locale].other;
    generated.sourceUrl = url(path);
    if (page.description && page.description !== title) generated.description = clip(page.description, DESCRIPTION_LIMIT);
    if (kind === "alias") generated.canonicalUrl = url(full(canonicalRel(entry)));
    const brand = ["product", "case"].includes(kind) ? brandOf(entry) : undefined;
    if (brand) {
      generated.brand = brand.name;
      generated.brandUrl = url(brand.path);
    }
    const parentRel = parentOf(entry);
    if (kind === "guide" && parentRel?.startsWith("/guides/series/")) {
      generated.series = titleOf(byRel.get(parentRel));
      const episode = /EP\.?\s*(\d+)/i.exec(title)?.[1] ?? /(?:guide|その)(\d+)$/i.exec(rel.replace(/\/$/, ""))?.[1];
      if (episode) generated.episode = Number(episode);
    }
    if (kind === "note" && parentRel?.startsWith("/categories/")) generated.category = titleOf(byRel.get(parentRel));
    const crumbRel = breadcrumbParent(entry);
    if (crumbRel && crumbRel !== parentRel && full(crumbRel) !== brand?.path && has(crumbRel))
      generated.breadcrumbUrl = url(full(crumbRel));
    const alternate = Object.entries(page.alternates ?? {}).find(([lang, target]) => lang !== locale && target !== path)?.[1];
    const translated = Boolean(alternate) && inventory.pages[alternate]?.status === 200;
    if (translated) generated.alternateUrl = url(alternate);
    generated.inSitemapXml = inXml.has(path);

    const props = [];
    const kept = new Map((prev?.props ?? []).filter((prop) => !GENERATED_PROPS.includes(prop.key)).map((prop) => [prop.key, prop]));
    for (const key of Object.keys(PROP_TYPES)) {
      if (key in generated) props.push({ key, value: generated[key] });
      else if (kept.has(key)) props.push(kept.get(key));
    }
    for (const [key, prop] of kept) if (!(key in PROP_TYPES)) props.push(prop);

    const icon = iconFor(kind, rel, title);
    if (!iconIds.has(icon)) throw new Error(`unknown icon ${icon} for ${path}`);
    const node = { id, title, ...(label ? { label } : {}), path, icon, props };
    const marks = marksFor({ kind, page, translated });
    if (marks.length) node.marks = marks;
    if (prev?.body) node.body = prev.body;
    nodes.set(rel, { node, kind, parentRel, entry });
  }

  // Assemble the tree.
  const children = new Map();
  for (const [rel, item] of nodes) {
    if (item.parentRel === undefined) continue;
    if (!children.has(item.parentRel)) children.set(item.parentRel, []);
    children.get(item.parentRel).push(rel);
  }
  const sortKey = (rel) => {
    const { node, kind, entry } = nodes.get(rel);
    const rootIndex = ROOT_ORDER.indexOf(rel);
    const kindOrder = [
      "products-page",
      "series-index",
      "archive",
      "zudo-case",
      "zudo-rail",
      "case-builder",
      "category",
      "support-page",
      "manuals",
      "contact",
      "archive-page",
      "rail-prices",
    ].indexOf(kind);
    const brand = node.props.find((prop) => prop.key === "brand")?.value ?? "";
    const episode = node.props.find((prop) => prop.key === "episode")?.value ?? 0;
    return {
      group: rootIndex >= 0 ? rootIndex : 100 + (kindOrder >= 0 ? kindOrder : 50) + (rel.endsWith("/others/") ? 10 : 0),
      brand: String(brand),
      episode,
      title: node.title,
      path: entry.path,
    };
  };
  const ordered = (list) =>
    list
      .map((rel) => [rel, sortKey(rel)])
      .sort(
        ([, a], [, b]) =>
          a.group - b.group || compare(a.brand, b.brand) || a.episode - b.episode || compare(a.title, b.title) || compare(a.path, b.path),
      )
      .map(([rel]) => rel);
  const build = (rel) => {
    const { node } = nodes.get(rel);
    const kids = ordered(children.get(rel) ?? []).map(build);
    return kids.length ? { ...node, children: kids } : node;
  };
  const tree = build("/");
  // Every page must hang off the root; a parent cycle (e.g. two aliases canonical to each other) would drop pages.
  const reached = new Set();
  const walk = (node) => {
    reached.add(node.path);
    node.children?.forEach(walk);
  };
  walk(tree);
  const unreachable = pages.filter(({ path }) => !reached.has(path)).map(({ path }) => path);
  if (unreachable.length) throw new Error(`${locale}: pages not reachable from the root: ${unreachable.join(", ")}`);

  const usedMarks = new Set([...nodes.values()].flatMap(({ node }) => node.marks ?? []));
  const settings = {
    allowUnknown: true,
    marks: MARKS.filter(({ id }) => usedMarks.has(id)).map(({ id, color, label }) => ({ id, color, label: label[locale] })),
    properties: Object.entries(PROP_TYPES).map(([key, type]) => ({
      key,
      label: labels[key],
      type,
      ...(key === "pageType" ? { options: [...new Set(Object.values(PAGE_TYPES[locale]))] } : {}),
      ...(key === "status" ? { options: config.status } : {}),
    })),
  };
  const project = { version: 2, name: config.name, body: PROJECT_NOTES[locale], settings, root: tree };
  return { project, nodes, pages, parentOf };
}

function report(results) {
  const lines = [];
  const date = inventory.retrievedAt.slice(0, 10);
  lines.push("# Takazudo Modular demo coverage", "");
  lines.push("Generated by `scripts/demo-snapshot/generate.mjs` from `apps/demo/snapshot/inventory.json`. Do not edit by hand.", "");
  lines.push("| Source | Value |", "| --- | --- |");
  lines.push(`| Production origin | ${inventory.origin} |`);
  lines.push(`| Retrieved | ${inventory.retrievedAt} |`);
  lines.push(`| Source repository | \`zudolab/zzmod\` main \`${ZZMOD_REVISION}\` (read-only route and exclusion cross-check) |`);
  lines.push(
    `| sitemap.xml URLs | ${inventory.sitemapXml.length} (${inventory.sitemapXml.filter((p) => !p.startsWith("/en/")).length} JA, ${inventory.sitemapXml.filter((p) => p.startsWith("/en/")).length} EN) |`,
  );
  lines.push(`| Paths visited | ${Object.keys(inventory.pages).length} |`, "");

  lines.push("## Projects", "", "| Project | File | Pages | Max depth | Validator |", "| --- | --- | --- | --- | --- |");
  for (const [locale, { project, validation, file }] of Object.entries(results))
    lines.push(
      `| ${project.name} | \`${file}\` | ${validation.pageCount} | ${validation.depth} | pass (limits ${MAX_PAGES} pages, ${MAX_DEPTH} levels) |`,
    );
  lines.push("");

  for (const [locale, { pages, nodes }] of Object.entries(results)) {
    const xml = inventory.sitemapXml.filter((p) => (locale === "en" ? p.startsWith("/en/") : !p.startsWith("/en/")));
    const demoPaths = new Set([...nodes.values()].map(({ entry }) => entry.path));
    const missing = xml.filter((p) => !demoPaths.has(p));
    const extra = [...demoPaths].filter((p) => !inXml.has(p)).sort();
    lines.push(`## ${locale === "ja" ? "Japanese" : "English"} (${demoPaths.size} pages)`, "");
    lines.push(`- sitemap.xml URLs: ${xml.length}; represented: ${xml.length - missing.length}; missing: ${missing.length}`);
    lines.push(`- Public pages outside sitemap.xml included: ${extra.length}`);
    for (const p of extra) lines.push(`  - \`${p}\``);
    if (missing.length) for (const p of missing) lines.push(`  - MISSING \`${p}\``);
    lines.push("", "| Section | sitemap.xml | Demo |", "| --- | --- | --- |");
    const section = (p) => {
      const rel = locale === "en" ? p.slice(3) || "/" : p;
      return rel === "/" ? "/" : "/" + rel.split("/")[1] + "/";
    };
    const counts = new Map();
    for (const p of xml) counts.set(section(p), [(counts.get(section(p))?.[0] ?? 0) + 1, counts.get(section(p))?.[1] ?? 0]);
    for (const p of demoPaths) counts.set(section(p), [counts.get(section(p))?.[0] ?? 0, (counts.get(section(p))?.[1] ?? 0) + 1]);
    for (const [name, [a, b]] of [...counts].sort((x, y) => y[1][1] - x[1][1] || compare(x[0], y[0])))
      lines.push(`| \`${name}\` | ${a} | ${b} |`);
    lines.push("");
  }

  lines.push("## Marks", "", "| Mark | Color | Japanese | English |", "| --- | --- | --- | --- |");
  const markCount = (locale, id) => [...results[locale].nodes.values()].filter(({ node }) => node.marks?.includes(id)).length;
  for (const { id, color, label } of MARKS)
    lines.push(`| ${label.ja} / ${label.en} | ${color} | ${markCount("ja", id)} | ${markCount("en", id)} |`);
  lines.push("");

  const ids = Object.values(results).flatMap(({ nodes }) => [...nodes.values()].map(({ node }) => node.id));
  const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
  lines.push("## Integrity", "");
  for (const [locale, { nodes }] of Object.entries(results)) {
    const aliases = [...nodes.values()].filter(({ kind }) => kind === "alias");
    lines.push(
      `- ${locale.toUpperCase()} alias URLs (served, listed in sitemap.xml, canonical points elsewhere; nested under their canonical page): ${aliases.length}`,
    );
    for (const { entry } of aliases) lines.push(`  - \`${entry.path}\` → \`${entry.page.canonical}\``);
  }
  lines.push(`- Duplicate ids within a project: none (validator)`);
  lines.push(`- Ids shared across the two projects: ${dupIds.length ? dupIds.join(", ") : "none"}`);
  lines.push(`- Duplicate paths: none (validator)`, "");

  lines.push("## Excluded paths", "");
  lines.push("| Path | Reason |", "| --- | --- |");
  for (const [prefix, reason] of Object.entries(EXCLUDED_PREFIXES)) lines.push(`| \`${prefix}*\` | ${reason} (never requested) |`);
  const redirects = Object.entries(inventory.pages).filter(([, page]) => page.status !== 200);
  const byTarget = new Map();
  for (const [path, page] of redirects) {
    const host = page.redirect?.startsWith("http") ? new URL(page.redirect).host : "same site";
    const key = `${path.replace(/[^/]+\/$/, "")}* → ${page.status} ${host}`;
    byTarget.set(key, (byTarget.get(key) ?? 0) + 1);
  }
  for (const [key, count] of byTarget)
    lines.push(`| \`${key.split(" → ")[0]}\` (${count} linked) | redirect ${key.split(" → ")[1]}: not a page on this site |`);
  lines.push("| `/404/`, `/en/404/` | error pages |");
  lines.push("", "## Source routes without public pages", "", "| Route | Reason |", "| --- | --- |");
  for (const [route, reason] of Object.entries(EMPTY_ROUTE_TEMPLATES)) lines.push(`| \`${route}\` | ${reason} |`);
  lines.push("");
  lines.push(`Retrieved ${date}.`, "");
  return lines.join("\n");
}

const results = {};
let changed = false;
for (const locale of Object.keys(LOCALES)) {
  const built = buildProject(locale);
  const validation = validateProject(built.project);
  results[locale] = { ...built, validation, file: LOCALES[locale].file };
  const text = JSON.stringify(built.project, null, 2) + "\n";
  const target = join(root, LOCALES[locale].file);
  if (!existsSync(target) || readFileSync(target, "utf8") !== text) {
    changed = true;
    if (!check) writeFileSync(target, text);
  }
  console.error(`${LOCALES[locale].file}: ${validation.pageCount} pages, depth ${validation.depth}`);
}
const coverage = report(results);
const coverageFile = join(root, "apps/demo/snapshot/coverage.md");
if (!existsSync(coverageFile) || readFileSync(coverageFile, "utf8") !== coverage) {
  changed = true;
  if (!check) writeFileSync(coverageFile, coverage);
}
for (const [locale, { pages, nodes }] of Object.entries(results)) {
  const xml = inventory.sitemapXml.filter((p) => (locale === "en" ? p.startsWith("/en/") : !p.startsWith("/en/")));
  const demo = new Set([...nodes.values()].map(({ entry }) => entry.path));
  const missing = xml.filter((p) => !demo.has(p));
  if (missing.length) {
    console.error(`${locale}: ${missing.length} sitemap.xml URLs missing from the demo`);
    process.exit(1);
  }
}
if (check && changed) {
  console.error("Demo snapshot output is out of date. Run: npm run demo:snapshot");
  process.exit(1);
}
