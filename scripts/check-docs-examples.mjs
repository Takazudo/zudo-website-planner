// Tests the JSON examples in the documentation against the real planner code (packages/zudo-website-planner/dist).
// Run `npm run build:package` first. Usage: node scripts/check-docs-examples.mjs [--verbose]
//
// It scans apps/docs/src/content/docs/**/*.mdx and docs-ja/**/*.mdx for fenced code blocks whose info string has
// a `check="<kind>"` attribute. Blocks without `check` are ignored. zudo-doc keeps unknown attributes as inert
// data-meta on the rendered <code>, so the blocks still render as normal code. Attribute values are double-quoted
// and cannot contain a double quote.
//
//   check="valid-sitemap"                    The CLI file check (`zudo-website-planner validate`) must pass.
//   check="invalid-sitemap" expect="..."     The CLI file check must fail and one reported error must contain the
//                                            expect substring (the validator's own, Japanese, message text).
//   check="valid-config"                     planner.config.json content that normalizeAppConfig accepts.
//   check="invalid-config" expect="..."      planner.config.json content that normalizeAppConfig rejects with a
//                                            message containing the expect substring.
//   check="changes" base="<name>"            A changes JSON (zudo-website-planner/changes-v1). The checker applies
//                                            it to the named sitemap block the way an agent must (every before has
//                                            to match, then after is written), validates the result, and requires
//                                            createChangeSet(base, result) to reproduce the example exactly. So the
//                                            example is what the planner itself would copy for that edit.
//   check="v1-upgrade" input="<name>"        The expected version 2 result of converting the named version 1 block
//                                            with upgradeProject; the result must also pass validateProject.
//   check="json"                             Only has to be well-formed JSON (for fragments and CLI output).
//
// `name="<name>"` labels a block so that `base` / `input` in the same file can refer to it. A named block may
// have no check of its own. Blocks are matched within one .mdx file.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const dist = join(repo, "packages/zudo-website-planner/dist");
const verbose = process.argv.includes("--verbose");

let model, config, validateFile;
try {
  model = await import(pathToFileURL(join(dist, "model/index.js")).href);
  config = await import(pathToFileURL(join(dist, "config/index.js")).href);
  validateFile = await import(pathToFileURL(join(dist, "cli/validate-file.js")).href);
} catch (error) {
  console.error("✗ Cannot load packages/zudo-website-planner/dist. Run `npm run build:package` first.");
  console.error("  " + error.message);
  process.exit(2);
}

const roots = ["apps/docs/src/content/docs", "apps/docs/src/content/docs-ja"].map((dir) => join(repo, dir));
const KINDS = new Set(["valid-sitemap", "invalid-sitemap", "valid-config", "invalid-config", "changes", "v1-upgrade", "json"]);

function mdxFiles(dir) {
  const out = [];
  let items;
  try {
    items = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const item of items) {
    const path = join(dir, item.name);
    if (item.isDirectory()) out.push(...mdxFiles(path));
    else if (item.isFile() && item.name.endsWith(".mdx")) out.push(path);
  }
  return out.sort();
}

/** Fenced code blocks with their info-string attributes. Handles indented fences and ``` / ~~~ of any length. */
function codeBlocks(text) {
  const lines = text.split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const open = /^(\s*)(`{3,}|~{3,})\s*([^`\s]*)\s*(.*)$/.exec(lines[i]);
    if (!open) continue;
    const [, indent, fence, lang, meta] = open;
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const close = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[j]);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) break;
      body.push(lines[j].startsWith(indent) ? lines[j].slice(indent.length) : lines[j].trimStart());
    }
    const attrs = {};
    for (const [, key, value] of meta.matchAll(/([A-Za-z][\w-]*)="([^"]*)"/g)) attrs[key] = value;
    blocks.push({ line: i + 1, lang, attrs, text: body.join("\n") });
    i = j;
  }
  return blocks;
}

const canonical = (value) =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        )
      : v,
  );
const same = (a, b) => canonical(a) === canonical(b);

const temp = mkdtempSync(join(tmpdir(), "zwp-docs-examples-"));
let tempIndex = 0;

async function fileReport(text) {
  const path = join(temp, `example-${++tempIndex}.json`);
  writeFileSync(path, text);
  return validateFile.validateProjectFile("example.json", path);
}

function parseJson(block) {
  try {
    return JSON.parse(block.text);
  } catch (error) {
    throw new Error("not valid JSON: " + error.message);
  }
}

function expectSubstring(block, messages) {
  const expected = block.attrs.expect;
  if (!expected) throw new Error(`check="${block.attrs.check}" needs expect="<message substring>"`);
  if (!messages.some((m) => m.includes(expected)))
    throw new Error(`expected an error containing "${expected}", got:\n      ${messages.join("\n      ") || "(no error)"}`);
}

/** Applies a changes-v1 document to a project the way the documented agent procedure requires. */
function applyChanges(base, changes) {
  if (changes.format !== model.CHANGES_FORMAT) throw new Error(`format must be ${model.CHANGES_FORMAT}`);
  if (changes.project !== base.name) throw new Error(`project "${changes.project}" does not match the base name "${base.name}"`);
  const pageFields = model.EDITABLE_PAGE_FIELDS;
  const mismatches = [];
  const compareFields = (where, current, before, fields) => {
    for (const field of fields) {
      const has = Object.hasOwn(before, field);
      if (has !== Object.hasOwn(current, field) || (has && !same(before[field], current[field])))
        mismatches.push(`${where}.${field}: current value differs from before`);
    }
  };
  if (changes.projectChanges) {
    const { before = {}, after = {} } = changes.projectChanges;
    compareFields("projectChanges", base, before, ["settings"]);
    if (Object.keys(before).some((k) => k !== "settings") || Object.keys(after).some((k) => k !== "settings"))
      mismatches.push("projectChanges may only contain settings");
  }
  const patches = [];
  for (const page of changes.pages ?? []) {
    const node = model.findNode(base.root, page.id);
    if (!node) {
      mismatches.push(`page ${page.id}: not found`);
      continue;
    }
    if (node.path !== page.path) mismatches.push(`page ${page.id}: path ${page.path} differs from ${node.path}`);
    const fields = [...new Set([...Object.keys(page.before ?? {}), ...Object.keys(page.after ?? {})])];
    const unknown = fields.filter((f) => !pageFields.includes(f));
    if (unknown.length) mismatches.push(`page ${page.id}: ${unknown.join(", ")} cannot be changed`);
    compareFields(`page ${page.id}`, node, page.before ?? {}, fields);
    const patch = { id: page.id };
    for (const field of fields) patch[field] = Object.hasOwn(page.after ?? {}, field) ? page.after[field] : null;
    patches.push(patch);
  }
  if (mismatches.length) throw new Error("the change does not apply to its base:\n      " + mismatches.join("\n      "));
  let next = structuredClone(base);
  if (changes.projectChanges) {
    const settings = changes.projectChanges.after?.settings;
    if (settings) next = model.applySettingsChange(next, settings);
    else {
      delete next.settings;
      model.validateProject(next);
    }
  }
  return model.applyPagePatches(next, patches);
}

async function check(block, named) {
  const kind = block.attrs.check;
  if (!KINDS.has(kind)) throw new Error(`unknown check="${kind}" (known: ${[...KINDS].join(", ")})`);
  if (kind === "json") return void parseJson(block);
  if (kind === "valid-sitemap" || kind === "invalid-sitemap") {
    const report = await fileReport(block.text);
    if (kind === "valid-sitemap") {
      if (!report.ok) throw new Error("expected to pass validation, got:\n      " + report.errors.join("\n      "));
    } else {
      if (report.ok) throw new Error("expected validation to fail, but it passed");
      expectSubstring(block, report.errors);
    }
    return;
  }
  if (kind === "valid-config" || kind === "invalid-config") {
    const value = parseJson(block);
    let message = null;
    try {
      config.normalizeAppConfig(value);
    } catch (error) {
      message = error.message;
    }
    if (kind === "valid-config" && message !== null) throw new Error("expected a valid config, got: " + message);
    if (kind === "invalid-config") {
      if (message === null) throw new Error("expected normalizeAppConfig to reject the config, but it was accepted");
      expectSubstring(block, [message]);
    }
    return;
  }
  const ref = kind === "changes" ? block.attrs.base : block.attrs.input;
  const attr = kind === "changes" ? "base" : "input";
  if (!ref) throw new Error(`check="${kind}" needs ${attr}="<name of a block in this file>"`);
  const source = named.get(ref);
  if (!source) throw new Error(`no block with name="${ref}" in this file`);
  const value = parseJson(block);
  const input = parseJson(source);
  if (kind === "changes") {
    const base = model.assertProject(input);
    const result = applyChanges(base, value);
    const regenerated = model.createChangeSet(base, result);
    if (!same(regenerated, value))
      throw new Error("createChangeSet does not reproduce the example. It would produce:\n" + JSON.stringify(regenerated, null, 2));
    return;
  }
  const upgraded = model.upgradeProject(input);
  if (!same(upgraded, value)) throw new Error("upgradeProject produces a different result:\n" + JSON.stringify(upgraded, null, 2));
  model.validateProject(upgraded);
}

const failures = [];
const counts = {};
let checked = 0;
for (const root of roots) {
  for (const file of mdxFiles(root)) {
    const blocks = codeBlocks(readFileSync(file, "utf8"));
    const named = new Map();
    for (const block of blocks) {
      if (!block.attrs.name) continue;
      if (named.has(block.attrs.name)) failures.push(`${relative(repo, file)}:${block.line}: duplicate name="${block.attrs.name}"`);
      named.set(block.attrs.name, block);
    }
    for (const block of blocks) {
      if (!block.attrs.check) continue;
      checked++;
      counts[block.attrs.check] = (counts[block.attrs.check] ?? 0) + 1;
      const where = `${relative(repo, file)}:${block.line} [${block.attrs.check}]`;
      try {
        await check(block, named);
        if (verbose) console.log("✓ " + where);
      } catch (error) {
        failures.push(`${where}: ${error.message}`);
      }
    }
  }
}
rmSync(temp, { recursive: true, force: true });

for (const failure of failures) console.error("✗ " + failure);
const breakdown = Object.entries(counts)
  .sort()
  .map(([kind, n]) => `${kind} ${n}`)
  .join(", ");
console.log(`${checked} documented examples checked (${breakdown || "none"}); ${failures.length} failed.`);
process.exitCode = failures.length ? 1 : 0;
