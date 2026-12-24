import { readFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { normalizeAppConfig, type AppConfig } from "../config/index.js";
import { CONFIG_FILE, readAppConfig } from "../zfb/project-files.js";
import { listIcons } from "./icons.js";
import { validateProjectFile } from "./validate-file.js";
import type { KnownIcons } from "./warnings.js";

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

/** Messages shown per file and kind. More would push the first ones out of an agent's view. */
const MAX_MESSAGES = 50;

function printMessages(heading: string, messages: string[], io: CliIo): void {
  if (!messages.length) return;
  io.err(heading);
  for (const message of messages.slice(0, MAX_MESSAGES)) io.err("  - " + message);
  if (messages.length > MAX_MESSAGES) io.err(`  ほか${messages.length - MAX_MESSAGES}件`);
}

async function knownIcons({ icons: { enabled, family } }: AppConfig, io: CliIo): Promise<KnownIcons | undefined> {
  if (!enabled) return undefined;
  try {
    return { family, ids: new Set((await listIcons(family)).map(({ id }) => id)) };
  } catch (error) {
    io.err(`⚠ ${CONFIG_FILE}: ${(error as Error).message}`);
    return undefined;
  }
}

async function runValidate(files: string[], io: CliIo): Promise<number> {
  let config: AppConfig;
  try {
    config = await readAppConfig(io.cwd);
  } catch (error) {
    if (!files.length) {
      io.err("✗ " + (error as Error).message);
      return 1;
    }
    // Named files do not depend on the config; it only says which icon family to compare with.
    config = normalizeAppConfig(undefined);
  }
  const targets = (files.length ? files : config.projects.map(({ file }) => file)).map((file) => ({ file, path: resolve(io.cwd, file) }));
  const icons = await knownIcons(config, io);
  let failed = 0;
  for (const target of targets) {
    const report = await validateProjectFile(target.file, target.path, icons);
    const name = display(io.cwd, target.path);
    if (report.ok) {
      io.out(
        `✓ ${name}: ${report.pageCount}ページ、最大${report.depth}階層` +
          (report.collectionCount ? `（コレクション${report.collectionCount}件、うち${report.collectionPageCount}ページ）` : "") +
          "。検証を通りました。",
      );
    } else failed++;
    printMessages(`✗ ${name}`, report.errors, io);
    printMessages(`⚠ ${name}: 警告${report.warnings.length}件。検証の結果には影響しません。`, report.warnings, io);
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
