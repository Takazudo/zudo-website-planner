// Integration coverage for the full public demo in apps/demo. Unit tests use the compact
// fixtures in ./fixtures; this file checks the production-scale data the demo actually ships.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { runCli } from "../src/cli/main.js";
import { normalizeAppConfig } from "../src/config/index.js";
import { MAX_PAGES, validateProject, type PlannerNode, type PlannerProject } from "../src/model/index.js";
import { buildIconCatalog } from "../src/zfb/icons.js";

const demo = (file: string) => new URL(`../../../apps/demo/${file}`, import.meta.url);
const readJson = <T>(file: string): T => JSON.parse(readFileSync(demo(file), "utf8")) as T;

interface Inventory {
  origin: string;
  sitemapXml: string[];
  pages: Record<string, { status: number; description?: string; video?: boolean }>;
}

const config = normalizeAppConfig(readJson("planner.config.json"));
const projects = config.projects.map(({ file }) => ({ file, project: readJson<PlannerProject>(file) }));
const inventory = readJson<Inventory>("snapshot/inventory.json");

const flatten = (node: PlannerNode, depth = 1, out: { node: PlannerNode; depth: number }[] = []) => {
  out.push({ node, depth });
  for (const child of node.children ?? []) flatten(child, depth + 1, out);
  return out;
};
const prop = (node: PlannerNode, key: string) => node.props?.find((p) => p.key === key)?.value;

describe("public demo projects", () => {
  it("lists the Japanese site first, then English, then the guides example", () => {
    expect(projects.map(({ file, project }) => [file, project.name])).toEqual([
      ["planner/sitemap.json", "Takazudo Modular / 日本語"],
      ["planner/sitemap-en.json", "Takazudo Modular / English"],
      ["planner/guides.json", "Takazudo Modular / ガイド"],
    ]);
  });

  it("passes the planner validator within the page and depth limits", () => {
    for (const { project } of projects) {
      const { pageCount } = validateProject(project);
      expect(pageCount).toBeLessThanOrEqual(MAX_PAGES);
    }
    expect(validateProject(projects[0]!.project).pageCount).toBeGreaterThan(400);
    expect(validateProject(projects[1]!.project).pageCount).toBeGreaterThan(350);
  });

  it("passes the validate command without errors or warnings", async () => {
    const err: string[] = [];
    expect(await runCli(["validate"], { cwd: fileURLToPath(demo(".")), out: () => {}, err: (line) => err.push(line) })).toBe(0);
    expect(err).toEqual([]);
  });

  it("uses only rounded zudo-icons ids", async () => {
    const { icons } = await buildIconCatalog("rounded");
    const { subjects } = await import("@takazudo/zudo-icons/metadata");
    expect(Object.keys(icons)).toEqual(subjects.map(({ id }) => id));
    const airplane = readFileSync(new URL(import.meta.resolve("@takazudo/zudo-icons/styles/rounded/icons/airplane.svg")), "utf8").trim();
    expect(icons.airplane.svg).toBe(airplane.replace("<svg ", '<svg class="zwp-icon-svg" aria-hidden="true" focusable="false" '));
    for (const { project } of projects)
      for (const { node } of flatten(project.root))
        if (node.icon) expect(Object.hasOwn(icons, node.icon), `${node.id}: ${node.icon}`).toBe(true);
  });

  it("represents every sitemap.xml URL of its locale with its public sourceUrl", () => {
    for (const [index, isEnglish] of [
      [0, false],
      [1, true],
    ] as const) {
      const nodes = flatten(projects[index]!.project.root).map(({ node }) => node);
      const paths = new Set(nodes.map((node) => node.path));
      const expected = inventory.sitemapXml.filter((path) => path.startsWith("/en/") === isEnglish);
      expect(expected.filter((path) => !paths.has(path))).toEqual([]);
      for (const node of nodes) {
        expect(inventory.pages[node.path]?.status, node.path).toBe(200);
        expect(prop(node, "sourceUrl")).toBe(inventory.origin + encodeURI(node.path));
        expect(prop(node, "pageType"), node.path).toBeTruthy();
        expect(node.path.startsWith("/en/") || node.path === "/en/").toBe(isEnglish);
      }
    }
  });

  it("marks pages from the inventory and defines only the marks in use", () => {
    const [ja, en] = projects.map(({ project }) => project);
    const marksAt = (project: PlannerProject) => new Map(flatten(project.root).map(({ node }) => [node.path, node.marks ?? []] as const));
    const japanese = marksAt(ja!);
    expect(ja!.settings?.marks?.map(({ label }) => label)).toEqual([
      "説明文なし",
      "英語版なし",
      "独自レイアウト",
      "ツール・フォーム",
      "YouTube動画あり",
      "自動生成の一覧",
    ]);
    expect(japanese.get("/")).toEqual(["custom-layout"]);
    expect(japanese.get("/zudo-web-synth/")).toEqual(["no-translation", "custom-layout", "interactive"]);
    expect(japanese.get("/metamodule-doc/faq/")).toEqual(["no-description", "no-translation"]);
    expect(japanese.get("/products/oxi-one-mk2-intro/")).toEqual(["video"]);
    // Every English page has a Japanese version, so the English legend leaves that mark out.
    expect(en!.settings?.marks?.map(({ id }) => id)).not.toContain("no-translation");
    for (const project of [ja!, en!]) {
      const used = new Set([...marksAt(project).values()].flat());
      expect(project.settings?.marks?.map(({ id }) => id).filter((id) => !used.has(id))).toEqual([]);
    }
  });

  it("keeps the documented nesting", () => {
    const parentOf = new Map<string, string>();
    for (const { project } of projects.slice(0, 2)) {
      const visit = (node: PlannerNode) =>
        node.children?.forEach((child) => {
          parentOf.set(child.path, node.path);
          visit(child);
        });
      visit(project.root);
    }
    expect(parentOf.get("/products/oxi-coral-intro/")).toBe("/products/");
    expect(parentOf.get("/brands/takazudo/zudo-case/10box-004/")).toBe("/brands/takazudo/zudo-case/");
    expect(parentOf.get("/brands/takazudo/zudo-case/")).toBe("/brands/takazudo/");
    expect(parentOf.get("/brands/takazudo/zudo-rail/prices/")).toBe("/brands/takazudo/zudo-rail/");
    expect(parentOf.get("/guides/oxi-coral-guide-ep1/")).toBe("/guides/series/oxi-coral-guide/");
    expect(parentOf.get("/guides/series/oxi-coral-guide/")).toBe("/guides/series/");
    expect(parentOf.get("/guides/archive/page/2/")).toBe("/guides/archive/");
    expect(parentOf.get("/support/manuals/")).toBe("/support/");
    expect(parentOf.get("/contact/thanks/")).toBe("/contact/");
    expect(parentOf.get("/en/contact/thanks/")).toBe("/en/contact/");
    expect(parentOf.get("/en/guides/series/power/")).toBe("/en/guides/series/");
  });

  it("keeps the ids and notes of the pages the earlier 25-page demo curated", () => {
    const nodes = new Map(flatten(projects[0]!.project.root).map(({ node }) => [node.id, node]));
    for (const id of ["home", "about", "products", "oxi-one", "brands", "brand-oxi", "guides", "support", "contact", "ref", "synth"])
      expect(nodes.has(id), id).toBe(true);
    expect(nodes.get("home")!.body).toContain("## ページ構成");
    expect(prop(nodes.get("products")!, "status")).toBe("レビュー中");
  });
});
