import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../src/cli/main.js";
import { readProjectFiles } from "../src/zfb/project-files.js";
import plugin from "../src/zfb/zfb-plugin.js";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "zwp-files-"));
  await writeFile(join(dir, "good.json"), await readFile(new URL("./fixtures/minimal.json", import.meta.url)));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const setup = (command: "build" | "dev") =>
  (plugin as unknown as { setup(context: object): Promise<void> }).setup({ command, projectRoot: dir, addVirtualModule: () => {} });

describe("project files in the build", () => {
  it("names every file that cannot be used, the reason and the next step", async () => {
    await writeFile(join(dir, "invalid.json"), JSON.stringify({ version: 2, name: "x", root: { id: "home", title: "Home", path: "x" } }));
    await writeFile(join(dir, "syntax.json"), "{ bad");
    await mkdir(join(dir, "folder.json"));
    await symlink(join(dir, "good.json"), join(dir, "link.json"));
    const files = ["good.json", "invalid.json", "syntax.json", "missing.json", "folder.json", "link.json"];
    const message = await readProjectFiles(dir, files).then(String, (error: Error) => error.message);
    expect(message.split("\n")).toEqual([
      "プロジェクトファイルを読み込めません。",
      "  - invalid.json: home の path は / で始まるサイト内パスにしてください。",
      expect.stringMatching(/^ {2}- syntax\.json: JSON として読めません: /),
      "  - missing.json: ファイルが見つかりません。",
      "  - folder.json: 通常のファイルではないため使用できません。",
      "  - link.json: 通常のファイルではないため使用できません。",
      "npm run validate を実行すると、すべての問題と場所を確認できます。",
    ]);
    expect((await readProjectFiles(dir, ["good.json"]))[0]).toMatchObject({ file: "good.json", project: { version: 2 } });
  });

  it.each([
    ["broken JSON", "{ bad"],
    ["an invalid value", '{ "localMode": "view" }'],
  ])("names planner.config.json and the next step for %s", async (_name, text) => {
    await writeFile(join(dir, "planner.config.json"), text);
    await expect(setup("build")).rejects.toThrow(/^planner\.config\.json: .+\nnpm run validate を実行すると/);
  });

  it("explains an unknown icon family", async () => {
    await writeFile(join(dir, "planner.config.json"), '{ "icons": { "family": "nope" } }');
    await expect(setup("dev")).rejects.toThrow("planner.config.json の icons.family を確認してください。");
  });

  it("explains a planner.config.json that cannot be read", async () => {
    await mkdir(join(dir, "planner.config.json"));
    await expect(setup("build")).rejects.toThrow(/planner\.config\.json を読めません（EISDIR）/);
    for (const command of ["validate", "icons"]) {
      const err: string[] = [];
      expect(await runCli([command], { cwd: dir, out: () => {}, err: (line) => err.push(line) })).toBe(1);
      expect(err).toEqual(["✗ planner.config.json を読めません（EISDIR）。通常のファイルであることと、読み取りの権限を確認してください。"]);
    }
  });
});
