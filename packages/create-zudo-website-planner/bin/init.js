import { lstat, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

export const RUNTIME_PACKAGE = "@takazudo/zudo-website-planner";
/** Must equal packages/zudo-website-planner/package.json version; a test keeps them in sync. */
export const RUNTIME_VERSION = "0.2.1";
export const ZFB_VERSION = "10.1.0";
export const DEFAULT_DIR = "zudo-website-planner";
export const SAMPLES = /** @type {const} */ (["minimal", "zzmod"]);

export const TEMPLATE_ROOT = fileURLToPath(new URL("../template/", import.meta.url));
/** Sample-specific files under template/_variants/<sample>/ replace or extend the base template. */
const VARIANTS_DIR = "_variants";

/**
 * @typedef {{ rel: string, source?: string, content?: string }} Entry
 * @typedef {{ out: (line: string) => void, err: (line: string) => void, cwd: string }} Io
 */

export const PACKAGE_SCRIPTS = {
  dev: "zfb dev --host 127.0.0.1",
  build: "zfb build",
  preview: "zfb preview --host 127.0.0.1",
  validate: "zudo-website-planner validate",
  icons: "zudo-website-planner icons",
};

export const PACKAGE_DEPENDENCIES = {
  [RUNTIME_PACKAGE]: RUNTIME_VERSION,
  "@takazudo/zfb": ZFB_VERSION,
  "@takazudo/zfb-runtime": ZFB_VERSION,
};

/** npm package name derived from the directory name. */
export function packageNameFor(dir) {
  const name = basename(resolve(dir))
    .toLowerCase()
    .replace(/[^a-z0-9._~-]+/g, "-")
    .replace(/^[._~-]+/, "")
    .replace(/[._~-]+$/, "")
    .slice(0, 214);
  return name && name !== "node_modules" ? name : "zudo-website-planner-project";
}

export function packageJsonFor(dir) {
  return {
    name: packageNameFor(dir),
    version: "0.0.0",
    private: true,
    type: "module",
    scripts: { ...PACKAGE_SCRIPTS },
    dependencies: { ...PACKAGE_DEPENDENCIES },
    engines: { node: ">=24" },
  };
}

/**
 * Validates a template-relative path and maps it to the output path.
 * `_gitignore` becomes `.gitignore` because npm drops .gitignore from packages.
 */
export function outputPath(rel) {
  if (typeof rel !== "string" || !rel || rel.includes("\\") || rel.includes("\0") || isAbsolute(rel) || /^[A-Za-z]:/.test(rel))
    throw new Error("テンプレートのパスが不正です: " + String(rel));
  const segments = rel.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === ".."))
    throw new Error("テンプレートのパスが不正です: " + rel);
  return segments.map((segment) => (segment === "_gitignore" ? ".gitignore" : segment)).join("/");
}

/** Joins an output path to the target and proves the result stays inside it. */
export function resolveInside(target, rel) {
  const absolute = join(target, ...outputPath(rel).split("/"));
  const back = relative(target, absolute);
  if (!back || back.startsWith("..") || isAbsolute(back) || back.split(sep).includes(".."))
    throw new Error("テンプレートのパスが不正です: " + rel);
  return absolute;
}

async function walk(root, dir = "", skipTop = false) {
  /** @type {Map<string, string>} */
  const files = new Map();
  for (const item of await readdir(join(root, dir), { withFileTypes: true })) {
    const rel = dir ? dir + "/" + item.name : item.name;
    if (skipTop && !dir && item.name === VARIANTS_DIR) continue;
    if (item.isDirectory()) for (const [k, v] of await walk(root, rel)) files.set(k, v);
    else if (item.isFile()) files.set(rel, join(root, rel));
    else throw new Error("テンプレートに通常のファイル以外があります: " + rel);
  }
  return files;
}

/** Files to write for a sample, as template-relative paths (before the _gitignore rename). */
export async function planEntries(target, sample, templateRoot = TEMPLATE_ROOT) {
  if (!SAMPLES.includes(sample)) throw new Error("--sample には " + SAMPLES.join(" か ") + " を指定してください。");
  const files = await walk(templateRoot, "", true);
  const variant = join(templateRoot, VARIANTS_DIR, sample);
  if (
    await stat(variant).then(
      (s) => s.isDirectory(),
      () => false,
    )
  )
    for (const [k, v] of await walk(variant)) files.set(k, v);
  /** @type {Entry[]} */
  const entries = [...files].map(([rel, source]) => ({ rel, source }));
  entries.push({ rel: "package.json", content: JSON.stringify(packageJsonFor(target), null, 2) + "\n" });
  for (const entry of entries) resolveInside(target, entry.rel);
  return entries.sort((a, b) => outputPath(a.rel).localeCompare(outputPath(b.rel)));
}

const REASONS = {
  EACCES: "権限がありません",
  EPERM: "権限がありません",
  EROFS: "読み取り専用の場所です",
  ENOSPC: "空き容量がありません",
  EDQUOT: "空き容量がありません",
  ENAMETOOLONG: "名前が長すぎます",
};

/** The file system refused something in the target directory. */
export class TargetError extends Error {
  constructor(path, code, { written = 0, partial = false } = {}) {
    super(`${path} に書き込めません（${code}${REASONS[code] ? ": " + REASONS[code] : ""}）。`);
    this.path = path;
    /** Files written before the failure. */
    this.written = written;
    /** True when the file at path was created but may be cut short. */
    this.partial = partial;
  }
}

/** Only failed system calls become a TargetError, so a bug in this program still shows its stack. */
const isSystemError = (error) => typeof error?.syscall === "string" && typeof error.code === "string";
const targetError = (path, error, progress) => (isSystemError(error) ? new TargetError(path, error.code, progress) : error);

const lstatOrNull = (path) => lstat(path).catch((error) => (error.code === "ENOENT" ? null : Promise.reject(targetError(path, error))));

/**
 * Classifies each entry: "free" can be written, "exists" already has something
 * at the path, "blocked" has a file or symlink where a parent directory goes.
 */
export async function inspect(target, entries) {
  const result = [];
  for (const entry of entries) {
    const rel = outputPath(entry.rel);
    const segments = rel.split("/");
    let state = "free";
    for (let i = 1; i < segments.length && state === "free"; i++) {
      const info = await lstatOrNull(join(target, ...segments.slice(0, i)));
      if (!info) break;
      if (!info.isDirectory()) state = "blocked";
    }
    if (state === "free" && (await lstatOrNull(join(target, ...segments)))) state = "exists";
    result.push({ entry, rel, state });
  }
  return result;
}

/**
 * Creates the project. Never overwrites or deletes anything: without force,
 * any conflict aborts before the first write; with force, conflicting paths
 * are skipped.
 */
export async function createProject({ target, sample = "minimal", force = false, templateRoot = TEMPLATE_ROOT }) {
  const info = await stat(target).catch((error) =>
    error.code === "ENOENT" ? null : error.code === "ENOTDIR" ? { isDirectory: () => false } : Promise.reject(targetError(target, error)),
  );
  if (info && !info.isDirectory()) return { status: "not-directory", written: [], skipped: [] };
  const entries = await planEntries(target, sample, templateRoot);
  const checked = await inspect(target, entries);
  const conflicts = checked.filter((c) => c.state !== "free");
  if (conflicts.length && !force) return { status: "conflict", written: [], skipped: conflicts.map((c) => c.rel), conflicts };
  const written = [];
  const skipped = conflicts.map((c) => c.rel);
  for (const { entry, rel, state } of checked) {
    if (state !== "free") continue;
    const path = resolveInside(target, entry.rel);
    const data = entry.content ?? (await readFile(/** @type {string} */ (entry.source)));
    await mkdir(dirname(path), { recursive: true }).catch((error) => {
      throw targetError(dirname(path), error, { written: written.length });
    });
    try {
      await writeFile(path, data, { flag: "wx" });
      written.push(rel);
    } catch (error) {
      if (error.code !== "EEXIST") {
        const partial = Boolean(await lstat(path).catch(() => null));
        throw targetError(path, error, { written: written.length, partial });
      }
      skipped.push(rel);
    }
  }
  return { status: "created", written, skipped, conflicts };
}

const HELP = `使い方: npm create @takazudo/zudo-website-planner@latest [ディレクトリ] -- [オプション]
       npx @takazudo/create-zudo-website-planner [ディレクトリ] [オプション]

zudo-website-planner のプロジェクトを作成します。ディレクトリの既定は ${DEFAULT_DIR} です。

オプション:
  --sample <minimal|zzmod>  初期データ。minimal は小さな見本、zzmod は Takazudo Modular の公開サンプル
                            （25ページ）とガイドのサンプル（10ページ）の2プロジェクト。既定は minimal
  --force                   空でないディレクトリでも、まだないファイルだけを書き込みます。
                            既存のファイルは上書きも削除もしません
  -h, --help                このヘルプを表示します
  -v, --version             バージョンを表示します`;

function packageJsonAdvice(io) {
  io.out("");
  io.out("package.json は変更していません。次の内容を追加してください。");
  io.out(JSON.stringify({ scripts: PACKAGE_SCRIPTS, dependencies: PACKAGE_DEPENDENCIES }, null, 2));
}

/** Runs the initializer and returns the exit code. */
export async function main(argv, io) {
  let parsed;
  try {
    parsed = parseArgs({
      // `npm create x dir -- --sample zzmod` can forward a literal "--"; options after it still count.
      args: argv.filter((arg) => arg !== "--"),
      allowPositionals: true,
      options: {
        sample: { type: "string", default: "minimal" },
        force: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (error) {
    io.err("✗ " + error.message);
    io.err("--help で使い方を確認してください。");
    return 1;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    io.out(HELP);
    return 0;
  }
  if (values.version) {
    const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
    io.out(pkg.version);
    return 0;
  }
  if (positionals.length > 1) {
    io.err("✗ ディレクトリは1つだけ指定してください: " + positionals.join(" "));
    return 1;
  }
  if (!SAMPLES.includes(/** @type {any} */ (values.sample))) {
    io.err("✗ --sample には " + SAMPLES.join(" か ") + " を指定してください。");
    return 1;
  }
  const dirArg = positionals[0] ?? DEFAULT_DIR;
  const target = resolve(io.cwd, dirArg);
  const shown = relative(io.cwd, target) || ".";
  let result;
  try {
    result = await createProject({ target, sample: values.sample, force: values.force });
  } catch (error) {
    if (!(error instanceof TargetError)) throw error;
    io.err("✗ " + error.message);
    if (error.written || error.partial) {
      io.err(`  ${error.written}件を書き込んだところで止まりました。書き込んだファイルは消していません。`);
      if (error.partial) io.err(`  ${error.path} は途中までしか書かれていない可能性があります。削除してください。`);
      io.err("原因を解消してから --force を付けて再実行すると、まだないファイルだけを書き込みます。");
    } else io.err("何も書き込んでいません。原因を解消するか、別の場所を指定してください。");
    return 1;
  }

  if (result.status === "not-directory") {
    io.err(`✗ ${shown} はディレクトリではありません。別の場所を指定してください。`);
    return 1;
  }
  if (result.status === "conflict") {
    io.err(`✗ ${shown} には作成するファイルと同じ名前のものがあります。何も書き込んでいません。`);
    for (const c of result.conflicts) io.err(`  - ${c.rel}${c.state === "blocked" ? "（親ディレクトリの位置にファイルがあります）" : ""}`);
    io.err("空のディレクトリを指定するか、--force で既存のファイルを残したまま不足分だけを書き込んでください。");
    return 1;
  }

  io.out(`✓ ${shown} に zudo-website-planner のプロジェクトを作成しました（サンプル: ${values.sample}）。`);
  io.out(`  書き込み ${result.written.length}件`);
  if (result.skipped.length) {
    io.out(`  既存のためスキップ ${result.skipped.length}件:`);
    for (const rel of result.skipped) io.out("    - " + rel);
  }
  if (result.skipped.includes("package.json")) packageJsonAdvice(io);
  io.out("");
  io.out("次の手順:");
  if (shown !== ".") io.out(`  cd ${shown.includes(" ") ? JSON.stringify(shown) : shown}`);
  io.out("  npm install");
  io.out("  npm run dev        # http://127.0.0.1:3000/ でローカル編集");
  io.out("  npm run validate   # planner/sitemap.json を検証");
  io.out("  npm run build      # 閲覧用の静的サイトを dist/ に出力");
  io.out("AIエージェントには AGENTS.md を読ませてください。");
  return 0;
}
