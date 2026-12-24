import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseProject, validateProject } from "../../zudo-website-planner/src/model/index.ts";
import { normalizeAppConfig } from "../../zudo-website-planner/src/config/index.ts";
import { runCli } from "../../zudo-website-planner/src/cli/main.ts";

const template = (rel) => new URL(`../template/${rel}`, import.meta.url);
const read = (url) => readFile(url, "utf8");

describe("template", () => {
  it("ships an identical copy of the runtime package schema", async () => {
    expect(await read(template("schema/sitemap.schema.json"))).toBe(
      await read(new URL("../../zudo-website-planner/schema/sitemap.schema.json", import.meta.url)),
    );
  });

  it("has a valid minimal sitemap and config", async () => {
    const project = parseProject(await read(template("planner/sitemap.json")));
    expect(validateProject(project).pageCount).toBe(8);
    const config = normalizeAppConfig(JSON.parse(await read(template("planner.config.json"))));
    expect(config.projects).toEqual([{ file: "planner/sitemap.json" }]);
  });

  it("has valid zzmod and guides samples listed in the zzmod config", async () => {
    expect(validateProject(parseProject(await read(template("_variants/zzmod/planner/sitemap.json")))).pageCount).toBe(25);
    expect(validateProject(parseProject(await read(template("_variants/zzmod/planner/guides.json")))).pageCount).toBe(10);
    const config = normalizeAppConfig(JSON.parse(await read(template("_variants/zzmod/planner.config.json"))));
    expect(config.projects.map((p) => p.file)).toEqual(["planner/sitemap.json", "planner/guides.json"]);
  });

  it("lists exactly the icon ids the runtime CLI reports", async () => {
    const out = [];
    const code = await runCli(["icons", "--json", "--family", "rounded"], { cwd: "/", out: (l) => out.push(l), err: () => {} });
    expect(code).toBe(0);
    expect(JSON.parse(await read(template("docs/icon-ids.json")))).toEqual(JSON.parse(out.join("\n")));
  });

  it("uses only known icon ids in the samples", async () => {
    const ids = new Set(JSON.parse(await read(template("docs/icon-ids.json"))).map((icon) => icon.id));
    for (const rel of ["planner/sitemap.json", "_variants/zzmod/planner/sitemap.json", "_variants/zzmod/planner/guides.json"]) {
      const visit = (node) => {
        if (node.icon) expect(ids.has(node.icon), rel + " " + node.icon).toBe(true);
        (node.children ?? []).forEach(visit);
      };
      visit(JSON.parse(await read(template(rel))).root);
    }
  });

  it.each(["./", "_variants/zzmod/"])("passes the validate command without errors or warnings: %s", async (rel) => {
    const err = [];
    expect(await runCli(["validate"], { cwd: fileURLToPath(template(rel)), out: () => {}, err: (l) => err.push(l) })).toBe(0);
    expect(err).toEqual([]);
  });

  it("documents the real commands and limits", async () => {
    const agents = await read(template("AGENTS.md"));
    expect(agents).toContain("npm run validate");
    expect(agents).toContain("500 ページ、12 階層");
    expect(await read(template("docs/applying-changes.md"))).toContain("zudo-website-planner/changes-v1");
    expect(await read(template(".agents/skills/plan-sitemap/SKILL.md"))).toMatch(/^---\nname: plan-sitemap\ndescription: /);
  });
});
