import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const DEMO_ROOT = join(REPO_ROOT, "apps/demo");
export const CONFIG_FILE = join(DEMO_ROOT, "planner.config.json");
export const SITEMAP_FILE = join(DEMO_ROOT, "planner/sitemap.json");
const BACKUP_DIR = join(tmpdir(), "zwp-e2e-backup-" + createHash("sha1").update(REPO_ROOT).digest("hex").slice(0, 10));

/** Repo-relative demo files the local suite may write through the dev API. */
export function plannerFiles(): string[] {
  const planner = readdirSync(join(DEMO_ROOT, "planner"))
    .filter((name) => name.endsWith(".json"))
    .map((name) => `apps/demo/planner/${name}`);
  return ["apps/demo/planner.config.json", ...planner];
}

export function backupPlannerFiles(): void {
  mkdirSync(join(BACKUP_DIR, "apps/demo/planner"), { recursive: true });
  for (const file of plannerFiles()) copyFileSync(join(REPO_ROOT, file), join(BACKUP_DIR, file));
}

/** Restores files only when their content differs, so the dev server sees no needless change events. */
/** Returns true when a file was rewritten, so callers can let the dev server settle. */
export function restorePlannerFiles(): boolean {
  let changed = false;
  for (const file of plannerFiles()) {
    const backup = join(BACKUP_DIR, file);
    if (!existsSync(backup)) continue;
    const saved = readFileSync(backup);
    const target = join(REPO_ROOT, file);
    if (!readFileSync(target).equals(saved)) {
      writeFileSync(target, saved);
      changed = true;
    }
  }
  return changed;
}

export function gitDirtyPlannerFiles(): string {
  return execFileSync("git", ["status", "--porcelain", "--", "apps/demo/planner.config.json", "apps/demo/planner"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  }).trim();
}

export function readJson<T = unknown>(file: string): T {
  return JSON.parse(readFileSync(file, "utf8")) as T;
}

export function writeJson(file: string, value: unknown): void {
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}
