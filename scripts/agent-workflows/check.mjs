import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
export const names = ["l-release", "l-release-audit", "l-release-recover", "l-zudo-bump", "l-deps-bump"];
const legacy = "l-make-release";
const clients = [".agents", ".claude", ".grok", ".codex"];
const read = (p) => fs.readFileSync(p, "utf8");
function physical(file, create = false) {
  let p = ".";
  for (const part of file.split("/")) {
    p = path.join(p, part);
    if (!fs.lstatSync(p, { throwIfNoEntry: false }) && create && p !== file) fs.mkdirSync(p);
    const stat = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!stat && create && p === file) return;
    assert(p === file ? stat?.isFile() && stat.nlink === 1 : stat?.isDirectory(), p);
  }
}
function wrapper(name, target, description) {
  const file = ".agents/skills/" + target + "/SKILL.md";
  return `---
name: ${name}
description: ${description}
disable-model-invocation: true
---

Read [${target}](../../../${file}) (repository root \`${file}\`) first. Stop if missing. Follow it with every argument unchanged, including flags and their values ($ARGUMENTS).
`;
}
export function check(write = false) {
  const expected = new Map();
  for (const name of names) {
    const file = ".agents/skills/" + name + "/SKILL.md";
    physical(file);
    const body = read(file);
    const match = body.match(
      /^---\nname: ([a-z-]+)\ndescription: ([a-zA-Z0-9 .,()/-]+)\ndisable-model-invocation: true\n---\n\n# .+\n\n[\s\S]{150,}$/,
    );
    assert.equal(match?.[1], name, file);
    expected.set(file, body);
    for (const client of [".claude", ".grok"]) expected.set(client + "/skills/" + name + "/SKILL.md", wrapper(name, name, match[2]));
  }
  for (const client of [".claude", ".codex"])
    expected.set(
      client + "/skills/" + legacy + "/SKILL.md",
      wrapper(legacy, "l-release", "Release both packages with optional version or major/minor/patch and --confirm."),
    );
  for (const [file, body] of expected) {
    physical(file, write);
    if (write && (!fs.existsSync(file) || read(file) !== body)) fs.writeFileSync(file, body);
    assert.equal(read(file), body, file);
  }
  for (const client of clients) {
    const root = client + "/skills";
    assert(fs.lstatSync(client).isDirectory() && fs.lstatSync(root).isDirectory());
    function visit(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = dir + "/" + entry.name;
        if (p === ".codex/skills/l-design-system") {
          const link = "../../.claude/skills/l-design-system";
          assert.equal(entry.isSymbolicLink() ? fs.readlinkSync(p) : read(p), link);
          continue;
        }
        assert(!entry.isSymbolicLink(), p);
        if (entry.isDirectory()) visit(p);
        else if (entry.name.toLowerCase() === "skill.md" && !expected.has(p)) {
          assert.equal(p, ".claude/skills/l-design-system/SKILL.md", "unexpected registration " + p);
          assert.match(read(p), /^---\nname: l-design-system\ndescription: >-\n(?:  [^\n]+\n)+---\n/);
        }
      }
    }
    visit(root);
  }
  const scopes = [".", "packages/zudo-website-planner", "tests"];
  const bodies = new Set();
  for (const dir of scopes) {
    for (const f of ["AGENTS.md", "CLAUDE.md"]) physical(path.join(dir, f));
    assert.equal(read(dir + "/CLAUDE.md"), "@AGENTS.md\n");
    const body = read(dir + "/AGENTS.md");
    assert(!bodies.has(body.trim()));
    bodies.add(body.trim());
    assert(!/CLAUDE\.md|^@/im.test(body) && body.length > 100 && body.length < 32768);
    if (dir === ".") for (const name of names) assert(body.includes(name));
  }
}
if (import.meta.main) check(process.argv.includes("--write"));
