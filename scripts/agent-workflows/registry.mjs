// Called from the OIDC job with no installed dependencies.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { existsSync, realpathSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
export const names = ["@takazudo/zudo-website-planner", "@takazudo/create-zudo-website-planner"];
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
export function npmVerifier() {
  // Use the pinned Node distribution's npm verifier, never workspace packages in the OIDC job.
  // mise can put an executable wrapper in bin/npm instead of the npm-cli.js symlink.
  const bundled = path.resolve(path.dirname(process.execPath), "../lib/node_modules/npm/bin/npm-cli.js");
  const cli = existsSync(bundled) ? bundled : realpathSync(execFileSync("which", ["npm"], { encoding: "utf8" }).trim());
  const sigstore = createRequire(import.meta.url)(path.resolve(path.dirname(cli), "../node_modules/sigstore"));
  assert.equal(typeof sigstore.verify, "function");
  return sigstore;
}
export async function verifyProvenance(document, name, version, hash, sha) {
  const type = "https://slsa.dev/provenance/v1";
  const matches = document.attestations.filter((a) => a.predicateType === type);
  assert.equal(matches.length, 1);
  const envelope = matches[0].bundle.dsseEnvelope;
  assert.equal(envelope.payloadType, "application/vnd.in-toto+json");
  assert.equal(envelope.signatures.length, 1);
  assert.match(envelope.signatures[0].sig, /^[a-zA-Z0-9+/]+={0,2}$/);
  const bundle = matches[0].bundle;
  assert(bundle.verificationMaterial.certificate.rawBytes);
  assert(bundle.verificationMaterial.tlogEntries.length > 0);
  await npmVerifier().verify(bundle, {
    certificateIssuer: "https://token.actions.githubusercontent.com",
    certificateOIDs: { "1.3.6.1.4.1.57264.1.3": sha },
    certificateIdentityURI: String.raw`^https://github\.com/Takazudo/zudo-website-planner/\.github/workflows/release\.yml@refs/heads/main$`,
    tlogThreshold: 1,
    ctLogThreshold: 1,
  });
  assert.match(hash, /^sha512-[A-Za-z0-9+/]{86}==$/);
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
  return true;
}
async function inspect(name, version, sha) {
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
    await verifyProvenance(await proof.json(), name, version, hash, sha);
  }
  return { file, state };
}
export function expected(mode) {
  assert(["both", "create", "metadata"].includes(mode));
  return { both: ["absent", "absent"], create: ["present", "absent"], metadata: ["present", "present"] }[mode];
}
const repo = "Takazudo/zudo-website-planner";
function evidence(sha) {
  const api = (route) => JSON.parse(execFileSync("gh", ["api", "repos/" + repo + "/" + route], { encoding: "utf8" }));
  const [run] = api("actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=" + sha).workflow_runs;
  const jobs = api("actions/runs/" + run.id + "/attempts/" + run.run_attempt + "/jobs").jobs;
  return { run, jobs, main: api("branches/main").commit.sha };
}
export function checkDelivery({ run, jobs, main }, sha) {
  assert.match(sha, /^[a-f0-9]{40}$/);
  assert.equal(main, sha);
  assert.equal(run.head_sha, sha);
  assert.equal(run.event, "push");
  assert.equal(run.head_branch, "main");
  assert.equal(run.path, ".github/workflows/ci.yml");
  assert.equal(run.conclusion, "success");
  assert(Number.isSafeInteger(run.id) && run.id > 0 && Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0);
  function success(items, name) {
    const found = items.filter((x) => x.name === name);
    assert.equal(found.length, 1, name);
    assert.equal(found[0].conclusion, "success", name);
    return found[0];
  }
  for (const name of [
    "Verify planner and demo",
    "Verify documentation",
    "Deploy demo to Cloudflare",
    "Deploy documentation to Cloudflare",
  ]) {
    const job = success(jobs, name);
    assert.equal(job.run_id, run.id);
    assert.equal(job.run_attempt, run.run_attempt);
    assert.equal(job.head_sha, sha);
    if (name.startsWith("Deploy ")) {
      const site = name.split(" ")[1];
      success(job.steps, "Deploy verified " + site + " output");
      success(job.steps, "Smoke test " + site);
    }
  }
}
export async function deliver({ version, remaining, sha, accepted, attempt }, io) {
  assert.equal(sha, accepted);
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const states = expected(remaining);
  const gate = () => checkDelivery(io.evidence(sha), sha);
  gate();
  const entries = await Promise.all(names.map((name) => io.inspect(name, version, sha)));
  assert.deepEqual(
    entries.map((e) => e.state),
    states,
    "reconcile both registry records before dispatch",
  );
  for (const [i, name] of names.entries()) {
    if (states[i] === "present") continue;
    assert.equal(attempt, "1", "reconcile prior submissions before new dispatch");
    const { state, file } = await io.inspect(name, version, sha);
    assert.equal(state, "absent");
    gate();
    await io.publish(name, file);
    // Do not advance to the initializer on publish exit status alone.
    for (let poll = 0; ; poll++) {
      const verified = await io.inspect(name, version, sha);
      if (verified.state === "present") break;
      assert(verified.state === "absent" && poll < 29, "registry confirmation pending");
      await io.wait();
    }
  }
}
if (import.meta.main) {
  const { VERSION, REMAINING, GITHUB_SHA, GITHUB_RUN_ATTEMPT, ACCEPTED } = process.env;
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.GITHUB_EVENT_NAME, "workflow_dispatch");
  assert.equal(process.env.GITHUB_REF, "refs/heads/main");
  assert.equal(process.env.GITHUB_REPOSITORY, repo);
  npmVerifier();
  await deliver(
    { version: VERSION, remaining: REMAINING, sha: GITHUB_SHA, accepted: ACCEPTED, attempt: GITHUB_RUN_ATTEMPT },
    {
      inspect,
      evidence,
      wait: () => new Promise((resolve) => setTimeout(resolve, 10000)),
      publish(name, file) {
        console.log("Submitting", name, VERSION);
        const env = { ...process.env };
        delete env.GH_TOKEN;
        execFileSync("npm", ["publish", file, "--access", "public"], { stdio: "inherit", env });
      },
    },
  );
}
