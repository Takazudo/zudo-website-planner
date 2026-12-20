import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readAppConfig } from "../zfb/project-files.js";
import { listIcons } from "./icons.js";
import { validateProjectFile } from "./validate-file.js";

export interface CliIo {
  cwd: string;
  out: (line: string) => void;
  err: (line: string) => void;
}

const HELP = `zudo-website-planner <コマンド> [オプション]

コマンド:
  validate [ファイル...]   プロジェクトファイルを検証します。
                           ファイルを省略すると planner.config.json の projects を、
                           設定がなければ planner/sitemap.json を検証します。
  icons                    ノードの icon に使える zudo-icons の ID を表示します。
    --family <名前>        アイコンのファミリー（既定は planner.config.json の icons.family、なければ rounded）
    --json                 JSON で出力します。

オプション:
  -h, --help               このヘルプを表示します。
  -v, --version            バージョンを表示します。`;

async function packageVersion(): Promise<string> {
  const pkg = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")) as { version: string };
  return pkg.version;
}

const display = (cwd: string, path: string) => {
  const rel = relative(cwd, path);
  return rel && !rel.startsWith("..") && !isAbsolute(rel) ? rel.split("\\").join("/") : path;
};

async function runValidate(files: string[], io: CliIo): Promise<number> {
  let targets: { file: string; path: string }[];
  if (files.length) {
    targets = files.map((file) => ({ file, path: resolve(io.cwd, file) }));
  } else {
    try {
      const config = await readAppConfig(io.cwd);
      targets = config.projects.map(({ file }) => ({ file, path: resolve(io.cwd, file) }));
    } catch (error) {
      io.err("✗ " + (error as Error).message);
      return 1;
    }
  }
  let failed = 0;
  for (const target of targets) {
    const report = await validateProjectFile(target.file, target.path);
    const name = display(io.cwd, target.path);
    if (report.ok) {
      io.out(
        `✓ ${name}: ${report.pageCount}ページ、最大${report.depth}階層` +
          (report.collectionCount ? `（コレクション${report.collectionCount}件、うち${report.collectionPageCount}ページ）` : "") +
          "。検証を通りました。",
      );
      continue;
    }
    failed++;
    io.err(`✗ ${name}`);
    for (const message of report.errors) io.err("  - " + message);
  }
  if (failed) io.err(`${targets.length}件中${failed}件のファイルにエラーがあります。`);
  return failed ? 1 : 0;
}

async function runIcons(args: string[], io: CliIo): Promise<number> {
  const { values } = parseArgs({ args, options: { family: { type: "string" }, json: { type: "boolean" } }, allowPositionals: false });
  let family = values.family;
  if (!family) {
    try {
      family = (await readAppConfig(io.cwd)).icons.family;
    } catch (error) {
      io.err("✗ " + (error as Error).message);
      return 1;
    }
  }
  let icons;
  try {
    icons = await listIcons(family);
  } catch (error) {
    io.err("✗ " + (error as Error).message);
    return 1;
  }
  if (values.json) io.out(JSON.stringify(icons, null, 2));
  else {
    const width = Math.max(...icons.map((icon) => icon.id.length));
    for (const icon of icons) io.out(`${icon.id.padEnd(width)}  ${icon.ja} / ${icon.en}`);
    io.err(`${icons.length}件（${family}）。icon には左端の ID を指定します。`);
  }
  return 0;
}

/** Runs the CLI and returns the exit code. */
export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const [command, ...rest] = argv;
  try {
    if (!command || command === "-h" || command === "--help" || command === "help") {
      io.out(HELP);
      return command ? 0 : 1;
    }
    if (command === "-v" || command === "--version") {
      io.out(await packageVersion());
      return 0;
    }
    if (rest.includes("-h") || rest.includes("--help")) {
      io.out(HELP);
      return 0;
    }
    if (command === "validate") {
      const { positionals } = parseArgs({ args: rest, options: {}, allowPositionals: true });
      return await runValidate(positionals, io);
    }
    if (command === "icons") return await runIcons(rest, io);
    io.err(`不明なコマンドです: ${command}`);
    io.err("zudo-website-planner --help で使い方を確認してください。");
    return 1;
  } catch (error) {
    if ((error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS")) {
      io.err("✗ " + (error as Error).message);
      io.err("zudo-website-planner --help で使い方を確認してください。");
      return 1;
    }
    throw error;
  }
}
