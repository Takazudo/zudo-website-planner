// Supply fresh remote evidence, never PR labels or body markers.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { names, verifyProvenance } from "./registry.mjs";
export const required = ["Verify planner and demo", "Verify documentation"];
export const targets = ["runtime", "create", "github", "demo", "docs"];
export function authorize(round, facts) {
  if (round.base !== "main" || round.kind !== "release") return false;
  assert.deepEqual(round.targets, targets);
  for (const key of ["baseSha", "head", "develop", "candidate", "tree"]) assert.match(round[key], /^[a-f0-9]{40}$/);
  assert.match(round.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(facts.current, round);
  assert.deepEqual(facts.approved, round);
  for (const name of required) {
    const result = facts.checks[name];
    assert.equal(result.status, "success");
    assert.deepEqual(result.round, round);
  }
  assert.deepEqual(facts.parents, [round.baseSha, round.head]);
  assert.equal(facts.tree, round.tree);
  assert.match(facts.accepted, /^[a-f0-9]{40}$/);
  assert.equal(facts.main, facts.accepted);
  assert.equal(facts.pushCI, facts.accepted);
  return true;
}
export async function pending(ledger, sha, version, authenticate = verifyProvenance) {
  const todo = [];
  for (const name of targets) {
    const item = ledger[name];
    assert.equal(item.sha, sha);
    if (["runtime", "create", "github"].includes(name)) assert.equal(item.version, version);
    if (item.state === "verified") {
      if (["runtime", "create"].includes(name)) {
        assert(item.provenance === sha && item.tag === "latest");
        assert.equal(await authenticate(item.attestations, names[targets.indexOf(name)], version, item.integrity, sha), true);
      }
      continue;
    }
    assert(item.state === "absent" && item.submitted === false, "unknown or possibly submitted " + name);
    todo.push(name);
  }
  assert(!todo.includes("runtime") || todo.includes("create"));
  assert(!todo.some((x) => x === "runtime" || x === "create") || todo.includes("github"));
  return todo;
}
export function reserve(createRef, readRef, main) {
  const ref = "refs/heads/release/planner";
  return createRef(ref, main) ? { owner: true, sha: main } : { owner: false, sha: readRef(ref) };
}
const read = (p) => readFileSync(p, "utf8");
const json = (p) => JSON.parse(read(p));
export function verifyNotes() {
  const runtime = "zudo-website-planner",
    creator = "create-" + runtime;
  const version = json("packages/" + runtime + "/package.json").version;
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  const lock = json("package-lock.json").packages;
  for (const name of [runtime, creator]) {
    const dir = "packages/" + name;
    assert.equal(json(dir + "/package.json").version, version);
    assert.equal(lock[dir].version, version);
    const log = read(dir + "/CHANGELOG.md");
    assert.equal(log.match(/^## \[([\d.]+)\] - /m)?.[1], version);
    assert(
      log
        .split("## [" + version + "]")[1]
        .split("\n## [")[0]
        .includes("\n- "),
    );
  }
  assert.equal(read("packages/" + creator + "/bin/init.js").match(/^export const RUNTIME_VERSION = "([^"]+)";$/m)?.[1], version);
  for (const demo of [json("apps/demo/package.json"), lock["apps/demo"]]) assert.equal(demo.dependencies["@takazudo/" + runtime], version);
  for (const page of ["v" + version, "unreleased"]) {
    const links = ["docs", "docs-ja"].map((locale) => {
      const source = read("apps/docs/src/content/" + locale + "/changelog/" + page + ".mdx");
      if (page !== "unreleased") {
        assert(source.includes("title: v" + version + "\n") && source.includes("\n- "));
        for (const name of [runtime, creator]) assert(source.includes("/@takazudo/" + name + "/v/" + version + ")"));
      }
      return [...source.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1].split("#")[0]);
    });
    assert.deepEqual(...links);
  }
  execFileSync(process.execPath, ["scripts/release-notes.mjs", version]);
}
if (import.meta.main) verifyNotes();
