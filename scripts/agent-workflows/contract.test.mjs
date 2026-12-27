import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { load } from "js-yaml";
import { check, names } from "./check.mjs";
import { candidate, plan, auditReport } from "./resolve-bumps.mjs";
import { required, targets, reserve, pending, authorize, verifyNotes } from "./release.mjs";
import { status, expected, verifyProvenance, deliver, npmVerifier } from "./registry.mjs";
const read = (p) => fs.readFileSync(p, "utf8");
function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "planner-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test("offline registration, physical scopes, compatibility and regeneration", (t) => {
  check();
  const root = temp(t);
  for (const p of [
    ".agents",
    ".grok",
    ".codex",
    ".claude",
    "AGENTS.md",
    "CLAUDE.md",
    ...["packages/zudo-website-planner", "tests"].flatMap((d) => [d + "/AGENTS.md", d + "/CLAUDE.md"]),
  ]) {
    fs.cpSync(p, root + "/" + p, { recursive: true, verbatimSymlinks: true });
  }
  const old = root + "/.codex/skills/l-design-system";
  if (fs.lstatSync(old).isSymbolicLink()) {
    const link = fs.readlinkSync(old);
    fs.unlinkSync(old);
    fs.writeFileSync(old, link);
  }
  const run = (...args) =>
    execFileSync(process.execPath, [path.resolve("scripts/agent-workflows/check.mjs"), ...args], {
      cwd: root,
      env: { HOME: root },
      stdio: "pipe",
    });
  run();
  for (const name of [...names, "l-make-release"]) {
    for (const dir of name === "l-make-release" ? [".codex", ".claude"] : [".grok", ".claude"]) {
      const p = root + "/" + dir + "/skills/" + name + "/SKILL.md";
      const body = read(p);
      assert(body.includes("$ARGUMENTS") && body.includes("Stop if missing"));
      assert.equal(load(body.split("---")[1]).name, name);
      const target = path.resolve(path.dirname(p), body.match(/\]\(([^)]+)\)/)[1]);
      assert.equal(target, root + "/.agents/skills/" + (name === "l-make-release" ? "l-release" : name) + "/SKILL.md");
      fs.unlinkSync(p);
      assert.throws(() => run());
      run("--write");
      run("--write");
      assert.equal(read(p), body);
    }
  }
  for (const p of [
    "CLAUDE.md",
    "tests/CLAUDE.md",
    "packages/zudo-website-planner/AGENTS.md",
    ".agents/skills/l-release/SKILL.md",
    ".grok/skills/l-deps-bump/SKILL.md",
  ]) {
    const file = root + "/" + p,
      original = read(file);
    for (const replacement of ["@CLAUDE.md\n", read(root + "/AGENTS.md"), original.replace("name: ", '"name": ')]) {
      if (replacement === original) continue;
      fs.writeFileSync(file, replacement);
      assert.throws(() => run());
    }
    fs.unlinkSync(file);
    assert.throws(() => run());
    fs.writeFileSync(file, original);
  }
  for (const p of [".grok/skills/l-release/SKILL.md", ".agents/skills/l-release", ".claude/skills"]) {
    const file = root + "/" + p;
    fs.renameSync(file, file + ".bak");
    fs.symlinkSync(file + ".bak", file);
    assert.throws(() => run("--write"));
    fs.unlinkSync(file);
    fs.renameSync(file + ".bak", file);
  }
  const nested = root + "/packages/zudo-website-planner/.agents/skills/hidden";
  const unrelated = "---\nname: l-unrelated\ndescription: Local helper\n---\n";
  for (const dir of [
    nested,
    root + "/packages/create-zudo-website-planner/template/.agents/skills/sample",
    root + "/tests/fixtures/.claude/skills/copied",
  ]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(dir + "/SKILL.md", "---\nname: l-release\n---\n");
  }
  assert.throws(() => run());
  for (const key of ['"name": l-release', "name: l-other\nname: l-release", "name: >-\n  l-release", "<<: {name: l-release}"]) {
    fs.writeFileSync(nested + "/SKILL.md", "---\n" + key + "\n---\n");
    assert.throws(() => run());
  }
  fs.writeFileSync(nested + "/SKILL.md", unrelated);
  run("--write");
  assert.equal(read(nested + "/SKILL.md"), unrelated);
  fs.symlinkSync(nested, root + "/tests/.agents");
  assert.throws(() => run());
  fs.unlinkSync(root + "/tests/.agents");
  fs.mkdirSync(root + "/.codex/skills/other");
  fs.writeFileSync(root + "/.codex/skills/other/SKILL.md", "---\n'name': l-release\n---\n");
  assert.throws(() => run());
});
test("actual routing, deployment boundaries, paired manifests, notes and artifact allowlists", () => {
  const ci = load(read(".github/workflows/ci.yml")),
    release = load(read(".github/workflows/release.yml"));
  assert.equal(ci.on.pull_request, null);
  assert.deepEqual(ci.on.push, { branches: ["main"] });
  for (const [i, id] of ["verify", "verify-docs"].entries()) {
    const job = ci.jobs[id];
    assert.equal(job.name, required[i]);
    assert.equal(job.if, undefined);
    assert(job.steps.every((step) => !step.if || step.if === "failure()"));
  }
  for (const id of ["deploy-demo", "deploy-docs"]) {
    assert.equal(ci.jobs[id].if, "github.event_name == 'push' && github.ref == 'refs/heads/main'");
    assert.deepEqual(ci.jobs[id].needs, ["verify", "verify-docs"]);
  }
  assert.deepEqual(Object.keys(release.on), ["workflow_dispatch"]);
  assert.equal(release.jobs.verify.if, "github.ref == 'refs/heads/main'");
  assert.equal(release.jobs.publish.needs, "verify");
  assert.equal(release.jobs["github-release"].needs, "publish");
  for (const workflow of [ci, release]) {
    const steps = workflow.jobs.verify.steps;
    assert(steps.some((s) => s.run === "node --test scripts/agent-workflows/contract.test.mjs" && !s.if));
  }
  verifyNotes();
  for (const [name, files] of [
    ["zudo-website-planner", ["dist", "styles", "schema", "CHANGELOG.md"]],
    ["create-zudo-website-planner", ["bin", "template", "README.md", "CHANGELOG.md"]],
  ]) {
    assert.deepEqual(JSON.parse(read("packages/" + name + "/package.json")).files, files);
  }
  for (const locale of ["docs", "docs-ja"])
    assert(!read("apps/docs/src/content/" + locale + "/changelog/unreleased.mdx").includes(".agents/skills/"));
});
const meta = { "dist-tags": { latest: "1.2.0", next: "2.0.0-next.9" }, versions: ["1.2.0", "2.0.0-next.10", "2.0.0-next.9"] };
test("numeric prereleases, graduation and no downgrade", () => {
  for (const p of ["^", "~", ""]) assert.equal(candidate(p + "1.0.0", meta).next, p + "1.2.0");
  const next = candidate("2.0.0-next.9", meta);
  assert.equal(next.next, "2.0.0-next.10");
  assert.match(next.reason, /stale/);
  assert.match(candidate("1.2.0-next.1", meta).reason, /graduation/);
  assert.equal(candidate("2.0.0", meta).next, undefined);
  assert.throws(() => candidate("1.0.0", { ...meta, versions: [null] }));
});
const report = (vulnerabilities = {}) => {
  const total = Object.keys(vulnerabilities).length;
  return {
    status: total ? 1 : 0,
    stdout: JSON.stringify({
      auditReportVersion: 2,
      metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: total, critical: 0, total } },
      vulnerabilities,
    }),
  };
};
const vulnerability = {
  name: "lib",
  severity: "high",
  range: "<1.1.0",
  isDirect: true,
  via: ["nested"],
  nodes: ["node_modules/lib"],
  fixAvailable: { name: "lib", version: "1.2.0", isSemVerMajor: false },
};
test("composite one inventory and one lookup per name, no dry-run writes or partial errors", async (t) => {
  const dir = temp(t);
  const write = (file, data) => {
    const p = dir + "/" + file;
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(data));
  };
  const first = "@takazudo/new";
  write("package.json", {
    dependencies: {
      [first]: "^1.0.0",
      lib: "~1.0.0",
      workspace: "workspace:*",
      alias: "npm:lib@1",
      a: "catalog:",
      b: "file:../b",
      c: "latest",
    },
    peerDependencies: { lib: "1.0.0" },
    overrides: { a: "1" },
  });
  write("apps/docs/package.json", { dependencies: { [first]: "1.0.0" } });
  for (const p of [
    "package-lock.json",
    "apps/docs/package-lock.json",
    "ZUDO_DEPS_PINS.md",
    "template/package.json",
    "fixtures/package.json",
    "nested/.git",
    "nested/package.json",
  ])
    write(p, {});
  fs.symlinkSync(dir, dir + "/loop");
  const snapshot = () =>
    fs.readdirSync(dir, { recursive: true }).map((p) => [p, fs.lstatSync(dir + "/" + p).isFile() ? read(dir + "/" + p) : null]);
  const before = snapshot(),
    calls = [],
    audits = [];
  const opts = {
    dir,
    composite: true,
    fetchPackage: (n) => {
      calls.push(n);
      return meta;
    },
    report: (r) => {
      audits.push(r);
      return auditReport(report({ lib: vulnerability }));
    },
  };
  const result = await plan({ ...opts, dry: true, apply: "anything" });
  assert.equal(audits.length, 2);
  assert.deepEqual(calls, [first, "lib"]);
  assert.equal(result.rows.length, 3);
  assert.equal(result.review.length, 9);
  assert.deepEqual(snapshot(), before);
  await assert.rejects(plan({ ...opts, apply: result.id, fetchPackage: (n) => (n === "lib" ? null : meta) }));
  await assert.rejects(plan({ ...opts, apply: "wrong" }));
  assert.deepEqual(snapshot(), before);
  assert(result.rows.find((row) => row.name === "lib").blocked);
  await assert.rejects(plan({ ...opts, apply: result.id }), /resolve peer conflicts/);
  assert.deepEqual(snapshot(), before);
  const manifest = JSON.parse(read(dir + "/package.json"));
  manifest.peerDependencies.lib = "^1.0.0";
  write("package.json", manifest);
  await assert.rejects(plan({ ...opts, apply: result.id }), /review the current plan/);
  const revised = await plan(opts);
  await plan({ ...opts, apply: revised.id });
  assert.equal(JSON.parse(read(dir + "/package.json")).dependencies.lib, "~1.2.0");
  const after = await plan({ ...opts, report: () => auditReport(report()) });
  assert.deepEqual(after.baseline[0].advisories, {});
  assert.equal((await plan({ dir, filters: [first], fetchPackage: () => meta })).rows.length, 2);
  for (const bad of [null, {}, false, ["1"], "", "^broken"]) {
    write("apps/docs/package.json", { dependencies: { lib: bad } });
    await assert.rejects(plan(opts));
  }
  for (const bad of [null, { ...vulnerability, via: [{}] }, { ...vulnerability, fixAvailable: { version: false } }])
    assert.throws(() => auditReport(report({ lib: bad })));
  assert.throws(() => auditReport({ status: 1, stdout: '{"error":"auth"}' }));
});
test("npm-only repository has no pnpm policy. Reference 24h scope for pnpm roots", () => {
  for (const root of [".", "apps/docs"]) assert(!fs.existsSync(root + "/pnpm-workspace.yaml"));
  const eligible = (name, hours) => name.startsWith("@takazudo/") || hours * 60 >= 1440;
  assert(eligible("@takazudo/new", 1));
  assert(!eligible("@other/new", 1));
  assert(!eligible("create-new", 1));
  assert(eligible("lib", 25));
});
const sha = (n) => String(n).repeat(40);
test("create-only claim, frozen approval, bot revisions, separate partial recovery", async () => {
  const refs = new Map();
  const claim = () =>
    reserve(
      (ref, main) => !refs.has(ref) && refs.set(ref, main),
      (ref) => refs.get(ref),
      sha(1),
    );
  assert(claim().owner);
  assert(!claim().owner);
  const round = {
    kind: "release",
    base: "main",
    baseSha: sha(1),
    head: sha(2),
    develop: sha(3),
    candidate: sha(4),
    tree: sha(5),
    version: "1.0.0",
    targets: [...targets],
  };
  const facts = {
    current: round,
    approved: structuredClone(round),
    checks: Object.fromEntries(required.map((n) => [n, { status: "success", round: structuredClone(round) }])),
    parents: [round.baseSha, round.head],
    tree: round.tree,
    accepted: sha(6),
    main: sha(6),
    pushCI: sha(6),
    latestDevelop: sha(7),
  };
  const writes = [];
  const deliver = (r, f) => {
    if (authorize(r, f)) writes.push(r.develop);
  };
  for (const kind of ["feature", "sync"]) deliver({ ...round, base: "develop", kind }, facts);
  for (const patch of [{ head: sha(9) }, { baseSha: sha(9) }, { candidate: sha(9) }, { targets: ["runtime"] }]) {
    const changed = { ...round, ...patch };
    assert.throws(() => deliver(changed, { ...facts, current: changed, approved: changed }));
  }
  const skipped = structuredClone(facts);
  skipped.checks[required[0]].status = "skipped";
  assert.throws(() => deliver(round, skipped));
  assert.deepEqual(writes, []);
  deliver(round, facts);
  assert.deepEqual(writes, [sha(3)]);
  const done = { state: "verified", sha: facts.main, version: round.version, provenance: facts.main, tag: "latest" };
  const ledger = Object.fromEntries(targets.map((n) => [n, { ...done }]));
  await assert.rejects(pending(ledger, facts.main, round.version));
  const todo = () => pending(ledger, facts.main, round.version, async () => true);
  ledger.github = { ...done, state: "absent", submitted: false };
  assert.deepEqual(await todo(), ["github"]);
  ledger.create = { ...done, state: "absent" };
  await assert.rejects(todo);
  ledger.create.submitted = false;
  assert.deepEqual(await todo(), ["create", "github"]);
  ledger.create.state = "unknown";
  await assert.rejects(todo);
});
test("registry uncertainty and conflicting completed versions block submission", () => {
  const name = "pkg",
    version = "1.2.0",
    hash = "sha512-example";
  const data = { name, "dist-tags": { latest: "1.0.0" }, versions: { "1.0.0": { version: "1.0.0" } } };
  assert.equal(status(data, name, version, hash), "absent");
  assert.throws(() => status({}, name, version, hash));
  data.versions[version] = {
    version,
    dist: { integrity: hash, attestations: { provenance: { predicateType: "https://slsa.dev/provenance/v1" } } },
  };
  data["dist-tags"].latest = version;
  assert.equal(status(data, name, version, hash), "present");
  assert.throws(() => status(data, name, version, "other"));
  assert.deepEqual(expected("create"), ["present", "absent"]);
  assert.deepEqual(expected("metadata"), ["present", "present"]);
});
test("plausible payload with empty signature cannot prove provenance", async () => {
  assert.equal(typeof npmVerifier().verify, "function");
  const repository = "https://github.com/Takazudo/zudo-website-planner";
  const predicateType = "https://slsa.dev/provenance/v1";
  const payload = Buffer.from(
    JSON.stringify({
      predicateType,
      subject: [{ name: "pkg:npm/%40takazudo/example@1.0.0", digest: { sha512: "00" } }],
      predicate: {
        buildDefinition: {
          externalParameters: { workflow: { repository, ref: "refs/heads/main", path: ".github/workflows/release.yml" } },
          resolvedDependencies: [{ uri: "git+" + repository + "@refs/heads/main", digest: { gitCommit: sha(1) } }],
        },
      },
    }),
  ).toString("base64");
  const document = {
    attestations: [{ predicateType, bundle: { dsseEnvelope: { payload, payloadType: "application/vnd.in-toto+json", signatures: [{}] } } }],
  };
  const verify = (commit) => verifyProvenance(document, "@takazudo/example", "1.0.0", "sha512-AA==", commit);
  await assert.rejects(verify(sha(1)));
  document.attestations[0].bundle.dsseEnvelope.signatures = [{ sig: "ZmFrZQ==" }];
  await assert.rejects(verify(sha(1)));
});
test("actual delivery gates bind push jobs and both site steps before any submission", async () => {
  const accepted = sha(6);
  const run = {
    id: 1,
    run_attempt: 1,
    head_sha: accepted,
    event: "push",
    head_branch: "main",
    path: ".github/workflows/ci.yml",
    conclusion: "success",
  };
  const jobs = [...required, "Deploy demo to Cloudflare", "Deploy documentation to Cloudflare"].map((name) => {
    const site = name.split(" ")[1];
    return {
      name,
      run_id: 1,
      run_attempt: 1,
      head_sha: accepted,
      conclusion: "success",
      steps: ["Deploy verified " + site + " output", "Smoke test " + site].map((name) => ({ name, conclusion: "success" })),
    };
  });
  const facts = { run, jobs, main: accepted };
  const inputs = { version: "1.0.0", remaining: "both", sha: accepted, accepted, attempt: "1" };
  const writes = [],
    registry = new Set();
  const io = {
    evidence: () => facts,
    inspect: async (name) => ({ file: name, state: registry.has(name) ? "present" : "absent" }),
    publish: async (name) => {
      writes.push(name);
      registry.add(name);
    },
  };
  for (const mutate of [
    (f) => (f.main = sha(7)),
    (f) => (f.run.head_sha = sha(7)),
    (f) => (f.run.event = "pull_request"),
    (f) => f.jobs[1].run_attempt++,
    (f) => (f.jobs[0].head_sha = sha(7)),
    (f) => (f.jobs[1].conclusion = "skipped"),
    (f) => (f.jobs[2].steps[0].conclusion = "skipped"),
    (f) => (f.jobs[3].steps[1].conclusion = "skipped"),
    (f) => (f.jobs[2].steps = []),
  ]) {
    const bad = structuredClone(facts);
    mutate(bad);
    await assert.rejects(deliver(inputs, { ...io, evidence: () => bad }));
  }
  await assert.rejects(deliver({ ...inputs, accepted: sha(7) }, io));
  assert.deepEqual(writes, []);
  const runtime = "@takazudo/zudo-website-planner",
    create = "@takazudo/create-zudo-website-planner";
  const unauthenticated = {
    ...io,
    inspect: async (name) => {
      if (registry.has(name)) throw Error("unverified runtime signature");
      return io.inspect(name);
    },
  };
  await assert.rejects(deliver(inputs, unauthenticated), /unverified/);
  assert.deepEqual(writes, [runtime]);
  await assert.rejects(deliver({ ...inputs, remaining: "create" }, unauthenticated), /unverified/);
  await assert.rejects(deliver(inputs, io));
  assert.deepEqual(writes, [runtime]);
  await deliver({ ...inputs, remaining: "create" }, io);
  assert.deepEqual(writes, [runtime, create]);
  await deliver({ ...inputs, remaining: "metadata" }, io);
  assert.deepEqual(writes, [runtime, create]);
});
