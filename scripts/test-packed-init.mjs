// End-to-end check of the published artifacts: packs both packages, runs the initializer from its
// tarball in a fresh consumer outside the repo, installs the runtime tarball and exercises
// validate, build (static read-only output) and dev (local edit through the real API).
// Usage: node scripts/test-packed-init.mjs [--keep]
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("..", import.meta.url));
const keep = process.argv.includes("--keep");
const temp = mkdtempSync(join(tmpdir(), "zwp-packed-init-"));
if (!relative(repo, temp).startsWith("..")) throw new Error("The temporary directory must be outside the repository.");
const packs = join(temp, "packs");
const consumer = join(temp, "consumer");
const project = join(consumer, "my-plan");
mkdirSync(packs);
mkdirSync(consumer);

const results = [];
const context = {};
let devServer;

function sh(command, args, { cwd = repo, timeout = 600_000, input } = {}) {
  console.log(`  $ ${[command, ...args].join(" ")}  (in ${cwd === repo ? "<repo>" : relative(temp, cwd) || "<temp>"})`);
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout,
    input,
    env: {
      ...process.env,
      npm_config_yes: "true",
      npm_config_fund: "false",
      npm_config_audit: "false",
      npm_config_update_notifier: "false",
    },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}
function expectOk(result, what) {
  if (result.status !== 0) throw new Error(`${what} exited ${result.status}\n${result.stdout}\n${result.stderr}`.trim());
  return result;
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function step(name, fn) {
  if (results.some((r) => r.status === "FAIL")) {
    results.push({ name, status: "SKIP", detail: "an earlier step failed" });
    return;
  }
  console.log(`\n▶ ${name}`);
  try {
    const detail = (await fn()) ?? "";
    results.push({ name, status: detail.startsWith("SKIP") ? "SKIP" : "PASS", detail: detail.replace(/^SKIP:?\s*/, "") });
    console.log(`  ${detail.startsWith("SKIP") ? "SKIP" : "PASS"} ${detail}`);
  } catch (error) {
    results.push({ name, status: "FAIL", detail: error.message.split("\n")[0] });
    console.log(`  FAIL ${error.message}`);
  }
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer(args, logName) {
  const log = createWriteStream(join(temp, logName));
  const child = spawn("npm", args, { cwd: project, detached: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env } });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  return child;
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((r) => child.once("exit", r));
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {}
  const timer = setTimeout(() => {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {}
  }, 5000);
  await exited;
  clearTimeout(timer);
}

async function waitFor(url, child, logName, timeoutMs = 120_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error(`server exited early; see ${join(temp, logName)}`);
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (response.ok) return response;
    } catch {}
    await sleep(500);
  }
  throw new Error(`timed out waiting for ${url}; see ${join(temp, logName)}`);
}

function listFiles(root, prefix = "") {
  return readdirSync(join(root, prefix), { withFileTypes: true }).flatMap((item) => {
    const rel = prefix ? prefix + "/" + item.name : item.name;
    return item.isDirectory() ? listFiles(root, rel) : [rel];
  });
}

function loadPlaywright() {
  for (const base of [
    import.meta.url,
    join(process.cwd(), "noop.js"),
    ...(process.env.NODE_PATH ?? "")
      .split(":")
      .filter(Boolean)
      .map((p) => join(p, "noop.js")),
  ]) {
    try {
      return createRequire(base)("playwright");
    } catch {}
  }
  for (const dir of ["/opt/node-tools/node_modules"]) {
    try {
      return createRequire(join(dir, "noop.js"))("playwright");
    } catch {}
  }
  return null;
}

try {
  await step("build the runtime package", () => {
    expectOk(sh("npm", ["run", "build", "-w", "@takazudo/zudo-website-planner"]), "build");
    assert(existsSync(join(repo, "packages/zudo-website-planner/dist/cli/index.js")), "dist/cli/index.js is missing");
  });

  await step("npm pack both packages", () => {
    const packed = JSON.parse(
      expectOk(
        sh("npm", [
          "pack",
          "--json",
          "--pack-destination",
          packs,
          "-w",
          "@takazudo/zudo-website-planner",
          "-w",
          "@takazudo/create-zudo-website-planner",
        ]),
        "npm pack",
      ).stdout,
    );
    const runtime = packed.find((p) => p.name === "@takazudo/zudo-website-planner");
    const create = packed.find((p) => p.name === "@takazudo/create-zudo-website-planner");
    const files = (p) => new Set(p.files.map((f) => f.path));
    const runtimeFiles = files(runtime);
    const createFiles = files(create);
    for (const f of ["dist/cli/index.js", "dist/zfb/zfb-plugin.js", "schema/sitemap.schema.json", "styles/planner.css"])
      assert(runtimeFiles.has(f), `runtime tarball lacks ${f}`);
    for (const f of [
      "bin/create.js",
      "bin/init.js",
      "README.md",
      "template/_gitignore",
      "template/.agents/skills/plan-sitemap/SKILL.md",
      "template/_variants/zzmod/planner/guides.json",
    ])
      assert(createFiles.has(f), `initializer tarball lacks ${f}`);
    assert(![...createFiles].some((f) => f.startsWith("test/")), "initializer tarball contains tests");
    context.runtimeTgz = join(packs, runtime.filename);
    context.createTgz = join(packs, create.filename);
    return `${runtime.filename} (${runtime.entryCount} files), ${create.filename} (${create.entryCount} files)`;
  });

  const runInit = (...args) =>
    sh("npm", ["exec", "--yes", `--package=${context.createTgz}`, "--", "create-zudo-website-planner", ...args], { cwd: consumer });

  await step("initializer refuses a non-empty directory with conflicts", () => {
    const busy = join(consumer, "busy");
    mkdirSync(busy);
    writeFileSync(join(busy, "README.md"), "keep me\n");
    const result = runInit("busy");
    assert(result.status === 1, `expected exit 1, got ${result.status}\n${result.stdout}${result.stderr}`);
    assert(result.stderr.includes("何も書き込んでいません"), "missing refusal message: " + result.stderr);
    assert(JSON.stringify(listFiles(busy)) === '["README.md"]', "files were written: " + listFiles(busy).join(", "));
    assert(readFileSync(join(busy, "README.md"), "utf8") === "keep me\n", "README.md was changed");
    return "exit 1, nothing written: " + result.stderr.trim().split("\n")[0];
  });

  await step("initializer creates a project in an empty directory", () => {
    mkdirSync(project);
    const result = expectOk(runInit("my-plan"), "initializer");
    const files = listFiles(project);
    for (const f of [
      ".gitignore",
      "AGENTS.md",
      ".agents/skills/plan-sitemap/SKILL.md",
      "planner/sitemap.json",
      "schema/sitemap.schema.json",
      "package.json",
    ])
      assert(files.includes(f), `missing ${f}`);
    assert(!files.includes("_gitignore"), "_gitignore was not renamed");
    return `${files.length} files; ${result.stdout.trim().split("\n")[0]}`;
  });

  await step("npm install with the runtime tarball", () => {
    expectOk(sh("npm", ["install", context.runtimeTgz], { cwd: project, timeout: 900_000 }), "npm install");
    const pkg = JSON.parse(readFileSync(join(project, "package.json"), "utf8"));
    assert(pkg.dependencies["@takazudo/zudo-website-planner"].startsWith("file:"), "runtime dependency does not point at the tarball");
    assert(existsSync(join(project, "node_modules/.bin/zudo-website-planner")), "zudo-website-planner bin is not linked");
    const installed = JSON.parse(readFileSync(join(project, "node_modules/@takazudo/zfb/package.json"), "utf8"));
    return `runtime ${pkg.dependencies["@takazudo/zudo-website-planner"]}, zfb ${installed.version}`;
  });

  await step("npm run validate", () => {
    const ok = expectOk(sh("npm", ["run", "--silent", "validate"], { cwd: project }), "validate");
    assert(/✓ planner\/sitemap\.json: \d+ページ/.test(ok.stdout), "unexpected output: " + ok.stdout);
    const broken = JSON.parse(readFileSync(join(project, "planner/sitemap.json"), "utf8"));
    broken.root.children.push({ id: broken.root.children[0].id, title: "重複", path: "/dup/" });
    writeFileSync(join(project, "broken.json"), JSON.stringify(broken));
    const bad = sh("npm", ["run", "--silent", "validate", "--", "broken.json"], { cwd: project });
    rmSync(join(project, "broken.json"));
    assert(bad.status === 1 && bad.stderr.includes("id が重複しています"), "broken file was not rejected: " + bad.stderr);
    return ok.stdout.trim() + " / broken file: exit 1";
  });

  await step("packed consumer validates and imports a page collection", () => {
    // A fictional collection, added to the generated project so the build and browser steps below carry it too.
    const file = join(project, "planner/sitemap.json");
    const sitemap = JSON.parse(readFileSync(file, "utf8"));
    const pages = Array.from({ length: 1500 }, (_, i) => ({
      id: `fn-${i + 1}`,
      title: `Field Note ${i + 1}`,
      path: `/field-notes/${i + 1}/`,
    }));
    sitemap.root.collections = [{ id: "field-notes-articles", title: "Field Notes articles", pages }];
    writeFileSync(file, JSON.stringify(sitemap, null, 2) + "\n");
    const ok = expectOk(sh("npm", ["run", "--silent", "validate"], { cwd: project }), "validate collections");
    assert(/コレクション1件、うち1500ページ/.test(ok.stdout), "collection summary missing: " + ok.stdout);
    const probe = [
      'import { parseProject, projectStats, serializeProject } from "@takazudo/zudo-website-planner/model";',
      'import { readFileSync } from "node:fs";',
      'const text = readFileSync("planner/sitemap.json", "utf8");',
      "const project = parseProject(text);",
      'if (serializeProject(project) !== text) throw new Error("round trip changed the file");',
      "console.log(JSON.stringify(projectStats(project)));",
    ].join("\n");
    const stats = JSON.parse(expectOk(sh("node", ["--input-type=module", "-e", probe], { cwd: project }), "model import").stdout);
    assert(stats.collections === 1 && stats.collectionPages === 1500, "unexpected stats " + JSON.stringify(stats));
    const bad = structuredClone(sitemap);
    bad.root.collections[0].pages[0].children = [];
    writeFileSync(join(project, "broken.json"), JSON.stringify(bad));
    const rejected = sh("npm", ["run", "--silent", "validate", "--", "broken.json"], { cwd: project });
    rmSync(join(project, "broken.json"));
    assert(
      rejected.status === 1 && rejected.stderr.includes("root.collections[0].pages[0]"),
      "broken collection was not located: " + rejected.stderr,
    );
    return ok.stdout.trim() + " / round trip ok / broken collection: exit 1";
  });

  await step("npm run build produces static read-only output", () => {
    expectOk(sh("npm", ["run", "build"], { cwd: project }), "build");
    const html = readFileSync(join(project, "dist/index.html"), "utf8");
    const match = /<script type="application\/json" id="zwp-boot">([\s\S]*?)<\/script>/.exec(html);
    assert(match, "dist/index.html has no #zwp-boot data");
    const boot = JSON.parse(match[1]);
    const source = JSON.parse(readFileSync(join(project, "planner/sitemap.json"), "utf8"));
    assert(boot.environment === "published", "boot environment is " + boot.environment);
    assert(
      boot.projects.length === 1 && JSON.stringify(boot.projects[0].project) === JSON.stringify(source),
      "boot data does not embed the project",
    );
    assert(!("session" in boot) && !/x-zwp-session|"session":"[0-9a-f]{64}"/.test(html), "static output carries a session");
    assert(!html.includes("/__zwp/api"), "index.html references the local API");
    return `boot: ${boot.environment}, ${boot.projects[0].project.name}, ${Object.keys(boot.icons.icons).length} icons`;
  });

  await step("static output loads without local API requests (browser)", async () => {
    const playwright = loadPlaywright();
    if (!playwright) return "SKIP: playwright is not installed";
    const port = await freePort();
    const preview = startServer(["run", "preview", "--", "--port", String(port)], "preview.log");
    try {
      await waitFor(`http://127.0.0.1:${port}/`, preview, "preview.log");
      const browser = await playwright.chromium.launch();
      try {
        const page = await browser.newPage();
        const apiRequests = [];
        page.on("request", (request) => {
          if (new URL(request.url()).pathname.startsWith("/__zwp/")) apiRequests.push(request.url());
        });
        await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
        await page.getByText("トップページ").first().waitFor({ timeout: 15000 });
        assert(apiRequests.length === 0, "published page requested " + apiRequests.join(", "));
        return "rendered トップページ, 0 requests to /__zwp/";
      } finally {
        await browser.close();
      }
    } finally {
      await stopServer(preview);
    }
  });

  await step("npm run dev edits planner/sitemap.json through the local API", async () => {
    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    const file = "planner/sitemap.json";
    const api = `${origin}/__zwp/api/project?file=${encodeURIComponent(file)}`;
    devServer = startServer(["run", "dev", "--", "--port", String(port)], "dev.log");
    try {
      const sessionResponse = await waitFor(`${origin}/__zwp/api/session`, devServer, "dev.log");
      const { session, revisions, projects } = await sessionResponse.json();
      assert(typeof session === "string" && session.length >= 32, "no session token");
      const rev = revisions[file];
      const target = projects[0].project.root.children.find((p) => p.id === "news") ?? projects[0].project.root.children[0];
      const patch = (body, headers = {}) =>
        fetch(api, {
          method: "PATCH",
          headers: { origin, "content-type": "application/json", "x-zwp-session": session, "if-match": rev, ...headers },
          body: JSON.stringify(body),
        });
      const page = (await fetch(origin + "/")).status;
      assert(page === 200, "GET / returned " + page);

      const noSession = await patch({ pages: [{ id: target.id, body: "x" }] }, { "x-zwp-session": "wrong" });
      assert(noSession.status === 403, "wrong session was not rejected: " + noSession.status);
      const title = await patch({ pages: [{ id: target.id, title: "変更後のタイトル" }] });
      assert(title.status === 422, "title patch was not rejected: " + title.status);

      const body = `${target.body ?? ""}\n\n- [ ] packed-init で追加した確認事項`.trim();
      const ok = await patch({ pages: [{ id: target.id, body }] });
      const okText = await ok.text();
      assert(ok.status === 200, `PATCH returned ${ok.status} ${okText}`);
      const newRev = JSON.parse(okText).rev;
      const onDisk = JSON.parse(readFileSync(join(project, file), "utf8"));
      const saved = onDisk.root.children.find((p) => p.id === target.id);
      assert(saved.body === body && saved.title === target.title, "planner/sitemap.json does not contain the edit");
      assert(newRev !== rev, "revision did not change");

      const stale = await patch({ pages: [{ id: target.id, body: "stale" }] });
      assert(stale.status === 412, "stale If-Match was not rejected: " + stale.status);
      expectOk(sh("npm", ["run", "--silent", "validate"], { cwd: project }), "validate after edit");
      return `session ok; wrong session 403; title PATCH 422 (title is not an API-editable field); body PATCH 200 written to disk; stale If-Match 412; validate ok`;
    } finally {
      await stopServer(devServer);
      devServer = undefined;
    }
  });
} finally {
  await stopServer(devServer);
}

const failed = results.some((r) => r.status === "FAIL");
console.log("\n==== test-packed-init summary ====");
for (const r of results) console.log(`${r.status.padEnd(4)}  ${r.name}${r.detail ? " — " + r.detail : ""}`);
console.log(failed ? "RESULT: FAIL" : "RESULT: PASS");
if (failed || keep) console.log(`Artifacts kept in ${temp}`);
else rmSync(temp, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
