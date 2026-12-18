import { mkdtemp, mkdir, readFile, rm, writeFile, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findDuplicateKeys } from "../src/cli/json-check.js";
import { runCli } from "../src/cli/main.js";

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);

let dir: string;
let out: string[];
let err: string[];
const run = (...argv: string[]) => runCli(argv, { cwd: dir, out: (l) => out.push(l), err: (l) => err.push(l) });
const write = async (file: string, value: unknown) => {
  await mkdir(join(dir, file, ".."), { recursive: true });
  await writeFile(join(dir, file), typeof value === "string" ? value : JSON.stringify(value, null, 2));
};

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "zwp-cli-"));
  out = [];
  err = [];
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("findDuplicateKeys", () => {
  it("reports the object path and position of a repeated key", () => {
    const text = '{\n  "root": {\n    "id": "a",\n    "children": [{ "id": "b", "title": "x", "title": "y" }]\n  }\n}';
    expect(findDuplicateKeys(text)).toEqual([{ path: "root.children[0]", key: "title", line: 4, column: 45 }]);
  });

  it("accepts equal keys in different objects and escaped strings", () => {
    expect(findDuplicateKeys('{"a":{"k":"\\"}"},"b":{"k":[1,{"k":true}]},"c\\u0041":null,"cA":0}')).toEqual([
      { path: "", key: "cA", line: 1, column: 58 },
    ]);
  });
});

describe("zudo-website-planner validate", () => {
  it("validates planner/sitemap.json when there is no planner.config.json", async () => {
    await mkdir(join(dir, "planner"));
    await copyFile(fixture("zzmod.json"), join(dir, "planner/sitemap.json"));
    expect(await run("validate")).toBe(0);
    expect(out).toEqual(["✓ planner/sitemap.json: 25ページ、最大3階層。検証を通りました。"]);
  });

  it("validates every project listed in planner.config.json", async () => {
    await write("planner.config.json", { projects: [{ file: "planner/a.json" }, { file: "planner/b.json" }] });
    await write("planner/a.json", await readFile(fixture("minimal.json"), "utf8"));
    await write("planner/b.json", await readFile(fixture("guides.json"), "utf8"));
    expect(await run("validate")).toBe(0);
    expect(out).toHaveLength(2);
    expect(out[1]).toContain("planner/b.json: 10ページ");
  });

  it("reports an invalid planner.config.json", async () => {
    await write("planner.config.json", { projects: [{ file: "../outside.json" }] });
    expect(await run("validate")).toBe(1);
    expect(err[0]).toMatch(/planner\.config\.json: projects\[\]\.file/);
  });

  it("fails with the node location for a duplicate id", async () => {
    const project = JSON.parse(await readFile(fixture("minimal.json"), "utf8"));
    project.root.children.push({ id: "guide", title: "重複", path: "/other/" });
    await write("site.json", project);
    expect(await run("validate", "site.json")).toBe(1);
    expect(err.join("\n")).toContain("id が重複しています → guide（場所: root.children[0]、root.children[1]）");
    expect(err.at(-1)).toBe("1件中1件のファイルにエラーがあります。");
  });

  it("points a property error at the page", async () => {
    await write("site.json", {
      version: 2,
      name: "Site",
      settings: { properties: [{ key: "status", type: "select", options: ["Draft"] }] },
      root: {
        id: "home",
        title: "Home",
        path: "/",
        children: [{ id: "a", title: "A", path: "/a/", props: [{ key: "status", value: "Done" }] }],
      },
    });
    expect(await run("validate", "site.json")).toBe(1);
    expect(err[1]).toBe("  - A (a) — status の値を確認してください（選択肢）。（場所: root.children[0]）");
  });

  it("rejects duplicate keys that JSON.parse would hide", async () => {
    await write("site.json", '{"version":2,"name":"S","root":{"id":"home","title":"Home","title":"Top","path":"/"}}');
    expect(await run("validate", "site.json")).toBe(1);
    expect(err[1]).toContain('キー "title" が同じオブジェクト内で重複しています（root、1行60列）');
  });

  it("explains legacy version 1 data instead of accepting it silently", async () => {
    await write("old.json", { version: 1, name: "Old", root: { id: "home", title: "Home", path: "/", summary: "概要", type: "top" } });
    expect(await run("validate", "old.json")).toBe(1);
    expect(err[1]).toMatch(/旧形式（version 1）のデータです。.*変換後の内容は検証を通ります。/);
  });

  it("reports unreadable and malformed files and keeps checking the rest", async () => {
    await write("bad.json", "{ version: 2 }");
    await write("good.json", await readFile(fixture("minimal.json"), "utf8"));
    expect(await run("validate", "missing.json", "bad.json", "good.json")).toBe(1);
    expect(err).toContain("  - ファイルが見つかりません。");
    expect(err.some((line) => line.startsWith("  - JSON として読めません"))).toBe(true);
    expect(out).toEqual(["✓ good.json: 2ページ、最大2階層。検証を通りました。"]);
    expect(err.at(-1)).toBe("3件中2件のファイルにエラーがあります。");
  });
});

describe("zudo-website-planner icons, help and version", () => {
  it("lists icon ids as JSON for the configured family", async () => {
    await write("planner.config.json", { icons: { family: "solid" } });
    expect(await run("icons", "--json")).toBe(0);
    const icons = JSON.parse(out.join("\n"));
    expect(icons.length).toBeGreaterThan(200);
    expect(icons).toContainEqual({ id: "home", ja: expect.any(String), en: "Home" });
  });

  it("rejects an unknown family", async () => {
    expect(await run("icons", "--family", "nope")).toBe(1);
    expect(err[0]).toContain("nope");
  });

  it("prints the package version and help", async () => {
    const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
    expect(await run("--version")).toBe(0);
    expect(out).toEqual([pkg.version]);
    expect(pkg.bin).toEqual({ "zudo-website-planner": "./dist/cli/index.js" });
    expect(await run("--help")).toBe(0);
    expect(out[1]).toContain("validate [ファイル...]");
    expect(await run("publish")).toBe(1);
    expect(err[0]).toBe("不明なコマンドです: publish");
  });
});
