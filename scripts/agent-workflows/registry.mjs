// Called from the OIDC job with no installed dependencies.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const names = ["@takazudo/zudo-website-planner", "@takazudo/create-zudo-website-planner"];
export function status(packument, name, version, integrity) {
  assert.equal(packument.name, name);
  const latest = packument["dist-tags"].latest;
  const parts = (v) => {
    assert.match(v, /^\d+\.\d+\.\d+$/);
    return v.split(".").map(BigInt);
  };
  const current = parts(latest),
    wanted = parts(version);
  assert(packument.versions[latest].version === latest);
  assert(Array.isArray(packument.versions) === false);
  if (!Object.hasOwn(packument.versions, version)) {
    const i = current.findIndex((part, index) => part !== wanted[index]);
    assert(i >= 0 && current[i] < wanted[i], "not newer than latest");
    return "absent";
  }
  const entry = packument.versions[version];
  assert.equal(entry.version, version);
  assert.equal(latest, version);
  assert.equal(entry.dist.integrity, integrity);
  assert(entry.dist.attestations.provenance.predicateType.startsWith("https://slsa.dev/provenance/"));
  return "present";
}
export function verifyProvenance(document, name, version, hash, sha) {
  const type = "https://slsa.dev/provenance/v1";
  const matches = document.attestations.filter((a) => a.predicateType === type);
  assert.equal(matches.length, 1);
  const envelope = matches[0].bundle.dsseEnvelope;
  assert(envelope.signatures.length > 0);
  const statement = JSON.parse(Buffer.from(envelope.payload, "base64"));
  assert.equal(statement.predicateType, type);
  assert.deepEqual(statement.subject, [
    {
      name: "pkg:npm/" + name.replace("@", "%40") + "@" + version,
      digest: { sha512: Buffer.from(hash.slice(7), "base64").toString("hex") },
    },
  ]);
  const build = statement.predicate.buildDefinition;
  const repository = "https://github.com/Takazudo/zudo-website-planner";
  assert.deepEqual(build.externalParameters.workflow, { repository, path: ".github/workflows/release.yml", ref: "refs/heads/main" });
  assert.match(sha, /^[a-f0-9]{40}$/);
  assert(build.resolvedDependencies.some((d) => d.uri === "git+" + repository + "@refs/heads/main" && d.digest.gitCommit === sha));
}
async function inspect(name, version) {
  const response = await fetch("https://registry.npmjs.org/" + encodeURIComponent(name), {
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  });
  assert(response.ok, "unknown registry state");
  const file = "./release-pack/" + name.slice(1).replace("/", "-") + "-" + version + ".tgz";
  const hash = "sha512-" + createHash("sha512").update(readFileSync(file)).digest("base64");
  const state = status(await response.json(), name, version, hash);
  if (state === "present") {
    const proof = await fetch("https://registry.npmjs.org/-/npm/v1/attestations/" + name.replace("/", "%2f") + "@" + version, {
      signal: AbortSignal.timeout(30000),
    });
    assert(proof.ok);
    verifyProvenance(await proof.json(), name, version, hash, process.env.GITHUB_SHA);
  }
  return { file, state };
}
export function expected(mode) {
  assert(["both", "create", "metadata"].includes(mode));
  return { both: ["absent", "absent"], create: ["present", "absent"], metadata: ["present", "present"] }[mode];
}
if (import.meta.main) {
  const { VERSION, REMAINING, GITHUB_SHA, GITHUB_RUN_ATTEMPT } = process.env;
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.GITHUB_EVENT_NAME, "workflow_dispatch");
  assert.equal(process.env.GITHUB_REF, "refs/heads/main");
  assert.equal(process.env.GITHUB_REPOSITORY, "Takazudo/zudo-website-planner");
  assert.match(VERSION, /^\d+\.\d+\.\d+$/);
  const states = expected(REMAINING);
  const entries = await Promise.all(names.map((name) => inspect(name, VERSION)));
  assert.deepEqual(
    entries.map((e) => e.state),
    states,
    "reconcile both registry records before dispatch",
  );
  for (const [i, name] of names.entries()) {
    if (states[i] === "present") continue;
    assert.equal(GITHUB_RUN_ATTEMPT, "1", "reconcile prior submissions before new dispatch");
    const main = execFileSync("git", ["ls-remote", "origin", "refs/heads/main"], { encoding: "utf8" }).split("\t")[0];
    assert.equal(main, GITHUB_SHA);
    const { state, file } = await inspect(name, VERSION);
    assert.equal(state, "absent");
    console.log("Submitting", name, VERSION);
    execFileSync("npm", ["publish", file, "--access", "public"], { stdio: "inherit" });
  }
}
