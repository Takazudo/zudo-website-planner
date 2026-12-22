// Playwright projects match specs by folder, and a spec that no project matches is skipped without a word.
// This fails on such a spec. Runs as part of `npm test`.
import { globSync } from "node:fs";
import { join, resolve } from "node:path";
import config from "../playwright.config.ts";

const testDir = resolve(import.meta.dirname, "..", config.testDir);
const patterns = config.projects.map((project) => project.testMatch);
if (!patterns.length || patterns.some((pattern) => !(pattern instanceof RegExp)))
  throw new Error("Every Playwright project needs a RegExp testMatch; update scripts/check-e2e-specs.mjs if that changed.");

const specs = globSync("**/*.spec.ts", { cwd: testDir, exclude: ["fixture-site/**"] });
if (!specs.length) throw new Error("No end-to-end specs found in " + testDir);

const orphans = specs.filter((spec) => !patterns.some((pattern) => pattern.test(join(testDir, spec))));
if (orphans.length) {
  console.error("No Playwright project matches these specs, so they never run:");
  for (const spec of orphans) console.error("  tests/e2e/" + spec);
  console.error("Move them into published/, local/ or demo/, or add a project to playwright.config.ts.");
  process.exit(1);
}
console.log(`${specs.length} end-to-end specs, each matched by a Playwright project.`);
