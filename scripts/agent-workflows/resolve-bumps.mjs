import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import semver from "semver";

const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const valid = (v) => typeof v === "string" && semver.valid(v) && !/^[v=\s]|\s$/.test(v);
const packageName = (n) => typeof n === "string" && /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i.test(n);
const read = (p) => fs.readFileSync(p, "utf8");
const ignored =
  /^(?:\.git|\.cache|\.next|\.zfb.*|\.wrangler|node_modules|dist|build|public-dist|out|coverage|test-results|playwright-report|fixtures?|fixture-site)$/;
export function inventory(dir) {
  const roots = [],
    files = [],
    review = [];
  function walk(current, root, template = false) {
    const entries = fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    if (current !== dir && entries.some((e) => e.name === ".git")) return;
    for (const e of entries) {
      if (e.isSymbolicLink() || ignored.test(e.name)) continue;
      const file = path.join(current, e.name);
      if (e.isFile() && /^(package-lock.json|pnpm-lock.yaml|yarn.lock)$/.test(e.name) && !template) {
        assert.equal(e.name, "package-lock.json", "Non-npm lock root " + current);
        root = current;
        assert(object(JSON.parse(read(file))), file);
        roots.push(root);
      }
      if (/^(templates?|pnpm-workspace.yaml|ZUDO_DEPS_PINS.md|init.js|catalog.json)$/.test(e.name)) review.push(file);
    }
    for (const e of entries) {
      const file = path.join(current, e.name);
      if (e.isSymbolicLink() || ignored.test(e.name)) continue;
      if (e.isDirectory()) walk(file, root, template || /^templates?$/.test(e.name));
      if (e.isFile() && e.name === "package.json" && !template) {
        assert(root && fs.statSync(file).nlink === 1, file);
        const raw = read(file),
          data = JSON.parse(raw);
        assert(
          object(data) && (!("packageManager" in data) || (typeof data.packageManager === "string" && /^npm@/.test(data.packageManager))),
          file,
        );
        files.push({ file, root, raw, data });
        for (const key of ["overrides", "catalog", "catalogs", "pnpm", "resolutions"])
          if (key in data) review.push({ file, key, value: data[key] });
      }
    }
  }
  walk(dir);
  assert(roots.length && files.length);
  return { roots, files, review };
}
export function candidate(spec, meta, first = true) {
  assert(
    object(meta) && Array.isArray(meta.versions) && meta.versions.length && meta.versions.every(valid) && object(meta["dist-tags"]),
    "invalid metadata",
  );
  const tags = meta["dist-tags"],
    versions = semver.rsort([...meta.versions]);
  assert(
    Object.values(tags).every((x) => valid(x) && versions.includes(x)) && valid(tags.latest) && !semver.prerelease(tags.latest),
    "invalid tags",
  );
  const prefix = spec.match(/^[~^]?/)[0],
    old = spec.slice(prefix.length);
  const pre = semver.prerelease(old);
  let target = tags.latest,
    reason = "latest";
  if (pre) {
    const line = versions.filter((v) => semver.prerelease(v)?.[0] === pre[0] && v.split("-")[0] === old.split("-")[0]);
    target = line[0] ?? old;
    reason = tags[pre[0]] === target ? "same line" : "stale or absent prerelease tag";
    if (semver.gte(tags.latest, old.split("-")[0])) return { reason: "review graduation", suggested: tags.latest };
  } else if (!first) {
    target = versions.find((v) => !semver.prerelease(v) && semver.major(v) === semver.major(old) && semver.lte(v, tags.latest)) ?? old;
    reason = "patch/minor";
  }
  if (semver.lte(target, old)) return { reason: semver.lt(target, old) ? "refuse downgrade" : "current (" + reason + ")" };
  return { next: prefix + target, reason };
}
export function auditReport({ status, stdout, stderr, error }) {
  assert(!error && [0, 1].includes(status), "audit unavailable " + String(error ?? stderr));
  const r = JSON.parse(stdout);
  assert(
    object(r) && !r.error && r.auditReportVersion === 2 && object(r.vulnerabilities) && object(r.metadata?.vulnerabilities),
    "audit error or unsupported report",
  );
  const counts = r.metadata.vulnerabilities;
  const levels = ["info", "low", "moderate", "high", "critical"];
  let sum = 0;
  for (const key of levels) {
    assert(Number.isSafeInteger(counts[key]) && counts[key] >= 0);
    sum += counts[key];
  }
  assert(sum === counts.total && sum === Object.keys(r.vulnerabilities).length && (!status || sum > 0), "inconsistent advisory counts");
  for (const level of levels) assert.equal(Object.values(r.vulnerabilities).filter((v) => v?.severity === level).length, counts[level]);
  for (const [name, v] of Object.entries(r.vulnerabilities)) {
    assert(
      packageName(name) &&
        object(v) &&
        v.name === name &&
        levels.includes(v.severity) &&
        typeof v.isDirect === "boolean" &&
        typeof v.range === "string" &&
        v.range.trim() &&
        semver.validRange(v.range),
    );
    assert(
      Array.isArray(v.nodes) &&
        v.nodes.length > 0 &&
        v.nodes.every((s) => typeof s === "string" && s.length) &&
        Array.isArray(v.via) &&
        v.via.length &&
        v.via.every((a) =>
          typeof a === "string"
            ? packageName(a)
            : object(a) &&
              Number.isSafeInteger(a.source) &&
              typeof a.title === "string" &&
              a.title.trim() &&
              typeof a.url === "string" &&
              a.url.startsWith("https://") &&
              levels.includes(a.severity) &&
              typeof a.range === "string" &&
              a.range.trim() &&
              semver.validRange(a.range),
        ),
    );
    const fix = v.fixAvailable;
    assert(
      typeof fix === "boolean" ||
        (object(fix) &&
          typeof fix.name === "string" &&
          packageName(fix.name) &&
          valid(fix.version) &&
          typeof fix.isSemVerMajor === "boolean"),
    );
  }
  return r.vulnerabilities;
}
function audit(root) {
  return auditReport(spawnSync("npm", ["audit", "--json"], { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
}
async function lookup(name) {
  const response = await fetch("https://registry.npmjs.org/" + encodeURIComponent(name), {
    headers: { accept: "application/vnd.npm.install-v1+json" },
    signal: AbortSignal.timeout(30000),
  });
  assert(response.ok, name + " registry " + response.status);
  const data = await response.json();
  assert(data.name === name && object(data.versions));
  return { "dist-tags": data["dist-tags"], versions: Object.keys(data.versions) };
}
export async function plan({ dir = ".", filters = [], composite = false, dry = false, apply, fetchPackage = lookup, report = audit } = {}) {
  const { roots, files, review } = inventory(dir);
  const local = new Set(files.map((f) => f.data.name));
  const baseline = roots.map((root) => ({ root, advisories: composite ? report(root) : undefined }));
  const cache = new Map(),
    rows = [],
    changed = new Set();
  assert(filters.every((f) => packageName(f) && f !== "all" && (composite || f.startsWith("@takazudo/"))));
  for (const item of files) {
    const { root, file, data } = item;
    for (const section of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      if (!(section in data)) continue;
      assert(object(data[section]), file + " " + section);
      for (const [name, spec] of Object.entries(data[section])) {
        assert(packageName(name) && typeof spec === "string" && spec.trim() === spec && spec.length, file + " " + name);
        assert(
          semver.validRange(spec) || /^(?:[a-z][a-z+.-]*:|[./~]?\/|git@|[\w.-]+\/[\w.-]+|[a-zA-Z][\w.-]*$)/i.test(spec),
          file + " invalid spec " + name,
        );
        const row = { root, file, section, name, spec };
        const first = name.startsWith("@takazudo/");
        if (section === "peerDependencies" || local.has(name) || !valid(spec.replace(/^[~^]/, ""))) {
          review.push(row);
          continue;
        }
        if ((!first && !composite) || (filters.length && !filters.includes(name))) continue;
        if (!cache.has(name)) cache.set(name, await fetchPackage(name));
        Object.assign(row, candidate(spec, cache.get(name), first));
        const advisory = baseline.find((b) => b.root === root).advisories?.[name];
        if (advisory) {
          row.remediation = advisory.fixAvailable;
          if (row.next && semver.satisfies(row.next.replace(/^[~^]/, ""), advisory.range, { includePrerelease: true })) {
            delete row.next;
            row.reason = "hold vulnerable candidate";
          }
        }
        rows.push(row);
        if (row.next) {
          data[section][name] = row.next;
          changed.add(item);
        }
      }
    }
  }
  for (const peer of review.filter((r) => r.section === "peerDependencies")) {
    for (const row of rows.filter((r) => r.name === peer.name)) {
      const proposed = (row.next ?? row.spec).replace(/^[~^]/, "");
      const compatible = semver.satisfies(proposed, peer.spec);
      (peer.candidates ??= []).push({ file: row.file, proposed, compatible });
      if (!compatible && row.next) {
        row.blocked = true;
        row.reason += " (blocked by peer in " + peer.file + ")";
      }
    }
  }
  const result = { baseline, rows, review };
  const id = createHash("sha256")
    .update(JSON.stringify([result, files.map((f) => f.raw), roots.map((r) => read(path.join(r, "package-lock.json")))]))
    .digest("hex");
  if (apply && !dry) {
    assert.equal(apply, id, "review the current plan first");
    assert(!rows.some((row) => row.blocked), "resolve peer conflicts with the owner and review a fresh plan");
    for (const { file, raw } of files) assert.equal(read(file), raw);
    for (const { file, data, raw } of changed)
      fs.writeFileSync(file, JSON.stringify(data, null, raw.match(/\n([ \t]+)"/)?.[1] ?? 2) + "\n");
  }
  return { ...result, id };
}
if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { json: { type: "boolean" }, "dry-run": { type: "boolean" }, apply: { type: "string" }, composite: { type: "boolean" } },
  });
  const result = await plan({
    filters: positionals.length === 1 && positionals[0] === "all" ? [] : positionals,
    dry: values["dry-run"],
    composite: values.composite,
    apply: values.apply,
  });
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else console.dir(result, { depth: null });
}
