// Run after the corresponding build, outside the credentialed jobs.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const internal = /scripts\/agent-workflows|\.(?:agents|grok|claude|codex)\/skills\/l-/;
if (process.argv[2] === "docs") {
  const base = "apps/docs/dist/";
  for (const [home, other] of [
    ["", "ja/"],
    ["ja/", ""],
  ]) {
    const html = readFileSync(base + home + "index.html", "utf8");
    for (const url of ["/" + other, "/" + home + "docs/getting-started/"])
      assert(html.includes("href=" + url + ">") || html.includes("href=" + url + " ") || html.includes('href="' + url + '"'), url);
  }
  for (const file of readdirSync(base, { recursive: true })) {
    if (/\.(html|json|txt|md)$/.test(file))
      assert(
        !internal.test(
          readFileSync(base + file, "utf8").replaceAll(
            /https:\/\/github\.com\/Takazudo\/zudo-website-planner\/(?:tree|blob)\/main\/\.claude\/skills\/l-(?:design-system|make-release)/g,
            "",
          ),
        ),
        file,
      );
  }
} else {
  for (const name of ["@takazudo/zudo-website-planner", "@takazudo/create-zudo-website-planner"]) {
    const [pkg] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--dry-run", "--json", "-w", name], { encoding: "utf8" }));
    assert.equal(pkg.name, name);
    assert(pkg.files.some((f) => f.path === "CHANGELOG.md"));
    assert(pkg.files.every((f) => !internal.test(f.path)));
  }
}
