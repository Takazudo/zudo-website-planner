// Prints the GitHub release notes of a version: the body of its English changelog page without the
// "Released:" line, with relative links pointing at the documentation site.
// Usage: node scripts/release-notes.mjs <version>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const version = process.argv[2];
if (!version) throw new Error("Usage: node scripts/release-notes.mjs <version>");

const page = `apps/docs/src/content/docs/changelog/v${version}.mdx`;
const site = "https://zudo-website-planner.zudolab.dev/docs/changelog/";
const source = readFileSync(fileURLToPath(new URL(`../${page}`, import.meta.url)), "utf8");

const notes = source
  .replace(/^---\n[\s\S]*?\n---\n/, "")
  .replace(/^Released:.*\n/m, "")
  .replace(/\]\((\.\.?\/[^)#\s]*?)(?:index)?\.mdx(#[^)\s]*)?\)/g, (_, path, hash = "") => {
    const url = new URL(path, site).href;
    return `](${url.endsWith("/") ? url : `${url}/`}${hash})`;
  })
  .trim();

if (!/^- /m.test(notes)) throw new Error(`${page} has no change entries`);
const relative = notes.match(/\]\(\.[^)]*\)/);
if (relative) throw new Error(`${page} has a relative link that cannot be converted: ${relative[0]}`);
console.log(notes);
