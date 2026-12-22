import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
/**
 * The published and local suites run against a compact fixture site (the original 25-page zzmod
 * sample and the guides sample) so their assertions do not depend on the full public demo data in
 * apps/demo, which tests/e2e/demo covers separately.
 */
export const SITE_DIR = "tests/e2e/fixture-site";
export const SITE_ROOT = join(REPO_ROOT, SITE_DIR);
export const CONFIG_FILE = join(SITE_ROOT, "planner.config.json");
export const SITEMAP_FILE = join(SITE_ROOT, "planner/sitemap.json");
const BACKUP_DIR = join(tmpdir(), "zwp-e2e-backup-" + createHash("sha1").update(REPO_ROOT).digest("hex").slice(0, 10));

/** Repo-relative fixture files the local suite may write through the dev API. */
export function plannerFiles(): string[] {
  const planner = readdirSync(join(SITE_ROOT, "planner"))
    .filter((name) => name.endsWith(".json"))
    .map((name) => `${SITE_DIR}/planner/${name}`);
  return [`${SITE_DIR}/planner.config.json`, ...planner];
}

export function backupPlannerFiles(): void {
  mkdirSync(join(BACKUP_DIR, SITE_DIR, "planner"), { recursive: true });
  for (const file of plannerFiles()) copyFileSync(join(REPO_ROOT, file), join(BACKUP_DIR, file));
}

/** Restores files only when their content differs, so the dev server sees no needless change events. */
export function restorePlannerFiles(): void {
  for (const file of plannerFiles()) {
    const backup = join(BACKUP_DIR, file);
    if (!existsSync(backup)) continue;
    const saved = readFileSync(backup);
    const target = join(REPO_ROOT, file);
    if (!readFileSync(target).equals(saved)) writeFileSync(target, saved);
  }
}

/**
 * Waits until the dev server serves the project files as they are on disk. No reload can follow: the
 * dev server watches planner.config.json only, and no test in the shared local project writes that file.
 */
export async function waitUntilServed(baseURL: string): Promise<void> {
  const { projects } = readJson<{ projects: { file: string }[] }>(CONFIG_FILE);
  const onDisk = projects.map(({ file }) => ({ file, project: readJson(join(SITE_ROOT, file)) }));
  await expect
    .poll(
      async () => {
        const response = await fetch(new URL("/__zwp/api/session", baseURL));
        return ((await response.json()) as { projects: unknown }).projects;
      },
      { message: "the dev server serves the restored planner files" },
    )
    .toEqual(onDisk);
}

export function gitDirtyPlannerFiles(): string {
  return execFileSync("git", ["status", "--porcelain", "--", `${SITE_DIR}/planner.config.json`, `${SITE_DIR}/planner`], {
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
