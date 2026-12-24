import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createProject, main, outputPath, packageNameFor, planEntries, resolveInside, RUNTIME_VERSION, ZFB_VERSION } from "../bin/init.js";

let dir;
let out;
let err;
const run = (...argv) => main(argv, { cwd: dir, out: (l) => out.push(l), err: (l) => err.push(l) });

async function listFiles(root, prefix = "") {
  const files = [];
  for (const item of await readdir(join(root, prefix), { withFileTypes: true })) {
    const rel = prefix ? prefix + "/" + item.name : item.name;
    if (item.isDirectory()) files.push(...(await listFiles(root, rel)));
    else files.push(rel);
  }
  return files.sort();
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "zwp-create-"));
  out = [];
  err = [];
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("create-zudo-website-planner", () => {
  it("explains a place it cannot write to, without a stack", async () => {
    const name = "x".repeat(300);
    expect(await run(name)).toBe(1);
    expect(err).toEqual([
      `✗ ${join(dir, name)} に書き込めません（ENAMETOOLONG: 名前が長すぎます）。`,
      "何も書き込んでいません。原因を解消するか、別の場所を指定してください。",
    ]);
  });

  it("says what is left behind when writing stops halfway, and --force finishes the project", async () => {
    // A file size limit makes the large docs/icon-ids.json fail the way a full disk does, for root too.
    const create = fileURLToPath(new URL("../bin/create.js", import.meta.url));
    const { code, stderr } = await new Promise((done) =>
      execFile("sh", ["-c", 'ulimit -f 16; exec "$0" "$1" my-plan', process.execPath, create], { cwd: dir }, (error, _out, stderr) =>
        done({ code: error?.code, stderr }),
      ),
    );
    const broken = join(dir, "my-plan/docs/icon-ids.json");
    const files = await listFiles(join(dir, "my-plan"));
    expect(code).toBe(1);
    expect(stderr.trim().split("\n")).toEqual([
      `✗ ${broken} に書き込めません（EFBIG）。`,
      `  ${files.length - 1}件を書き込んだところで止まりました。書き込んだファイルは消していません。`,
      `  ${broken} は途中までしか書かれていない可能性があります。削除してください。`,
      "原因を解消してから --force を付けて再実行すると、まだないファイルだけを書き込みます。",
    ]);
    expect(files.length).toBeGreaterThan(1);
    await rm(broken);
    expect(await run("my-plan", "--force")).toBe(0);
    expect(await listFiles(join(dir, "my-plan"))).toHaveLength(18);
  });

  it("creates the minimal project in a new directory", async () => {
    expect(await run("my-plan")).toBe(0);
    const files = await listFiles(join(dir, "my-plan"));
    expect(files).toEqual([
      ".agents/skills/plan-sitemap/SKILL.md",
      ".gitignore",
      "AGENTS.md",
      "CLAUDE.md",
      "README.md",
      "docs/applying-changes.md",
      "docs/authoring.md",
      "docs/icon-ids.json",
      "docs/node-spec.md",
      "package.json",
      "pages/index.tsx",
      "planner.config.json",
      "planner/sitemap.json",
      "schema/sitemap.schema.json",
      "styles/global.css",
      "tsconfig.json",
      "zfb.config.ts",
      "zudo-website-planner-env.d.ts",
    ]);
    const pkg = JSON.parse(await readFile(join(dir, "my-plan/package.json"), "utf8"));
    expect(pkg).toMatchObject({
      name: "my-plan",
      private: true,
      type: "module",
      scripts: {
        dev: "zfb dev --host 127.0.0.1",
        build: "zfb build",
        validate: "zudo-website-planner validate",
        icons: "zudo-website-planner icons",
      },
      dependencies: {
        "@takazudo/zudo-website-planner": RUNTIME_VERSION,
        "@takazudo/zfb": "10.1.0",
        "@takazudo/zfb-runtime": "10.1.0",
      },
    });
    expect(pkg.scripts.preview).toMatch(/^zfb preview/);
    expect(out[0]).toContain("my-plan に zudo-website-planner のプロジェクトを作成しました（サンプル: minimal）");
  });

  it("renames _gitignore to .gitignore", async () => {
    expect(await run("p")).toBe(0);
    expect(await readFile(join(dir, "p/.gitignore"), "utf8")).toContain("node_modules/");
    expect(outputPath("_gitignore")).toBe(".gitignore");
    expect(outputPath("sub/_gitignore")).toBe("sub/.gitignore");
  });

  it("uses the default directory name", async () => {
    expect(await run()).toBe(0);
    expect(JSON.parse(await readFile(join(dir, "zudo-website-planner/package.json"), "utf8")).name).toBe("zudo-website-planner");
  });

  it("copies the zzmod and guides samples as two projects", async () => {
    expect(await run("z", "--", "--sample", "zzmod")).toBe(0);
    const config = JSON.parse(await readFile(join(dir, "z/planner.config.json"), "utf8"));
    expect(config.projects).toEqual([{ file: "planner/sitemap.json" }, { file: "planner/guides.json" }]);
    // The initializer sample stays the compact 25-page site (also the e2e fixture); the public demo
    // in apps/demo carries the complete production structure instead.
    const sample = await readFile(join(dir, "z/planner/sitemap.json"), "utf8");
    expect(sample).toBe(await readFile(new URL("../../../tests/e2e/fixture-site/planner/sitemap.json", import.meta.url), "utf8"));
    expect(JSON.parse(sample).name).toBe("Takazudo Modular");
    expect(await readFile(join(dir, "z/planner/guides.json"), "utf8")).toBe(
      await readFile(new URL("../../../apps/demo/planner/guides.json", import.meta.url), "utf8"),
    );
  });

  it("refuses a non-empty directory with conflicts and writes nothing", async () => {
    await mkdir(join(dir, "busy/planner"), { recursive: true });
    await writeFile(join(dir, "busy/README.md"), "mine");
    await writeFile(join(dir, "busy/planner/sitemap.json"), "{}");
    await writeFile(join(dir, "busy/notes.txt"), "keep");
    expect(await run("busy")).toBe(1);
    expect(err[0]).toContain("何も書き込んでいません");
    expect(err).toContain("  - README.md");
    expect(err).toContain("  - planner/sitemap.json");
    expect(await listFiles(join(dir, "busy"))).toEqual(["README.md", "notes.txt", "planner/sitemap.json"]);
    expect(await readFile(join(dir, "busy/README.md"), "utf8")).toBe("mine");
  });

  it("allows a non-empty directory without conflicts", async () => {
    await mkdir(join(dir, "other"));
    await writeFile(join(dir, "other/notes.txt"), "keep");
    expect(await run("other")).toBe(0);
    expect(await readFile(join(dir, "other/notes.txt"), "utf8")).toBe("keep");
  });

  it("with --force writes only missing files and never overwrites", async () => {
    await mkdir(join(dir, "busy/planner"), { recursive: true });
    await writeFile(join(dir, "busy/README.md"), "mine");
    await writeFile(join(dir, "busy/package.json"), '{"name":"existing"}');
    await writeFile(join(dir, "busy/planner/sitemap.json"), "{}");
    await writeFile(join(dir, "busy/docs"), "a file where a directory goes");
    expect(await run("busy", "--force")).toBe(0);
    expect(await readFile(join(dir, "busy/README.md"), "utf8")).toBe("mine");
    expect(await readFile(join(dir, "busy/package.json"), "utf8")).toBe('{"name":"existing"}');
    expect(await readFile(join(dir, "busy/planner/sitemap.json"), "utf8")).toBe("{}");
    expect(await readFile(join(dir, "busy/docs"), "utf8")).toBe("a file where a directory goes");
    expect(await readFile(join(dir, "busy/AGENTS.md"), "utf8")).toContain("npm run validate");
    const text = out.join("\n");
    for (const rel of ["README.md", "package.json", "planner/sitemap.json", "docs/node-spec.md"]) expect(text).toContain("    - " + rel);
    expect(text).toContain("package.json は変更していません");
    expect(text).toContain('"validate": "zudo-website-planner validate"');
    expect(text).toContain('"@takazudo/zudo-website-planner": "' + RUNTIME_VERSION + '"');
  });

  it("does not write through a symlinked directory inside the target", async () => {
    await mkdir(join(dir, "outside"));
    await mkdir(join(dir, "t"));
    await symlink(join(dir, "outside"), join(dir, "t/docs"));
    expect(await run("t")).toBe(1);
    expect(err.join("\n")).toContain("docs/node-spec.md（親ディレクトリの位置にファイルがあります）");
    expect(await run("t", "--force")).toBe(0);
    expect(await readdir(join(dir, "outside"))).toEqual([]);
  });

  it("refuses a target that is a file", async () => {
    await writeFile(join(dir, "plan"), "x");
    expect(await run("plan")).toBe(1);
    expect(err[0]).toBe("✗ plan はディレクトリではありません。別の場所を指定してください。");
    expect(await run("plan", "--force")).toBe(1);
    expect(await run("plan/sub")).toBe(1);
    expect(await readFile(join(dir, "plan"), "utf8")).toBe("x");
  });

  it("rejects path traversal in template entries", async () => {
    for (const bad of ["../evil", "a/../../evil", "/etc/passwd", "a\\b", "", "a//b", "./a", "C:/x"])
      expect(() => outputPath(bad)).toThrow();
    expect(() => resolveInside(dir, "../x")).toThrow(/テンプレートのパスが不正です/);
    const template = join(dir, "template");
    await mkdir(template);
    await symlink("/etc/hostname", join(template, "link"));
    await expect(createProject({ target: join(dir, "out"), templateRoot: template })).rejects.toThrow(/通常のファイル以外/);
  });

  it("rejects bad arguments", async () => {
    expect(await run("--sample", "big")).toBe(1);
    expect(err[0]).toContain("--sample には minimal か zzmod");
    expect(await run("a", "b")).toBe(1);
    expect(await run("--nope")).toBe(1);
    expect(await readdir(dir)).toEqual([]);
  });

  it("prints help and version", async () => {
    expect(await run("--help")).toBe(0);
    expect(out[0]).toContain("npm create @takazudo/zudo-website-planner@latest");
    const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
    expect(await run("--version")).toBe(0);
    expect(out.at(-1)).toBe(pkg.version);
  });

  it("derives a valid npm package name from the directory", () => {
    expect(packageNameFor("/x/My Site!")).toBe("my-site");
    expect(packageNameFor("/x/.hidden")).toBe("hidden");
    expect(packageNameFor("/x/サイト")).toBe("zudo-website-planner-project");
    expect(packageNameFor("/x/node_modules")).toBe("zudo-website-planner-project");
  });

  it("plans the same entries for an existing target and keeps them inside it", async () => {
    const entries = await planEntries(join(dir, "x"), "minimal");
    expect(entries.every((e) => !e.rel.startsWith("_variants/"))).toBe(true);
  });
});

describe("version pins", () => {
  it("keeps the runtime version constant in sync with the runtime package", async () => {
    const runtime = JSON.parse(await readFile(new URL("../../zudo-website-planner/package.json", import.meta.url), "utf8"));
    expect(RUNTIME_VERSION).toBe(runtime.version);
    expect(ZFB_VERSION).toBe(runtime.peerDependencies["@takazudo/zfb"]);
    const demo = JSON.parse(await readFile(new URL("../../../apps/demo/package.json", import.meta.url), "utf8"));
    expect(demo.dependencies["@takazudo/zfb-runtime"]).toBe(ZFB_VERSION);
  });
});
