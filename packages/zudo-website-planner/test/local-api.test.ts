import { mkdtemp, mkdir, readFile, readdir, rm, stat, symlink, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_COLLECTION_PAGES } from "../src/model/index.js";
import { createLocalApi, LOCAL_API_BASE, MAX_BODY_BYTES, type DevRequest } from "../src/zfb/local-api.js";

const HOST = "127.0.0.1:3401";
const SESSION = "test-session";
const FILE = "planner/sitemap.json";

const initial = {
  version: 2,
  name: "test",
  extra: { kept: true },
  root: {
    title: "Top",
    id: "home",
    path: "/",
    icon: "home",
    body: "note",
    props: [
      { key: "b", value: 1 },
      { key: "a", value: 2 },
    ],
    children: [{ id: "child", title: "Child", path: "/child/" }],
  },
};

let root: string;
let api: Awaited<ReturnType<typeof createLocalApi>>;

async function writeConfig(config: Record<string, unknown>) {
  await writeFile(
    join(root, "planner.config.json"),
    JSON.stringify({ projects: [{ file: FILE }, { file: "planner/other.json" }], ...config }),
  );
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "zwp-local-api-"));
  await mkdir(join(root, "planner"));
  await writeFile(join(root, FILE), JSON.stringify(initial, null, 2) + "\n");
  await writeFile(join(root, "planner/other.json"), JSON.stringify({ ...initial, name: "other" }));
  await chmod(join(root, FILE), 0o640);
  await writeConfig({});
  api = await createLocalApi({ projectRoot: root, session: SESSION });
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

const writeHeaders = (rev: string | undefined, extra: Record<string, string> = {}) => ({
  host: HOST,
  origin: "http://" + HOST,
  "content-type": "application/json",
  "x-zwp-session": SESSION,
  ...(rev ? { "if-match": rev } : {}),
  ...extra,
});

function request(method: string, path: string, headers: Record<string, string>, body?: unknown): DevRequest {
  return {
    method,
    url: LOCAL_API_BASE + path,
    headers,
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  };
}

async function currentRev(file = FILE) {
  const res = await api.handle(request("GET", "/project?file=" + encodeURIComponent(file), { host: HOST }));
  expect(res?.status).toBe(200);
  return (JSON.parse(res!.body!) as { rev: string }).rev;
}

const patchPage = (rev: string, fields: Record<string, unknown>, extra?: Record<string, string>) =>
  api.handle(request("PATCH", "/project?file=" + FILE, writeHeaders(rev, extra), { pages: [{ id: "home", ...fields }] }));

const onDisk = async (file = FILE) => JSON.parse(await readFile(join(root, file), "utf8"));

describe("local API: session", () => {
  it("returns projects, revisions and the session with no-store", async () => {
    const res = await api.handle(request("GET", "/session", { host: HOST }));
    expect(res?.status).toBe(200);
    expect(res?.headers?.["cache-control"]).toBe("no-store");
    const body = JSON.parse(res!.body!);
    expect(body.session).toBe(SESSION);
    expect(body.projects.map((p: { file: string }) => p.file)).toEqual([FILE, "planner/other.json"]);
    expect(body.revisions[FILE]).toMatch(/^"[0-9a-f]{64}"$/);
  });

  it("hides the session when allowEdit is false", async () => {
    await writeConfig({ allowEdit: false });
    const body = JSON.parse((await api.handle(request("GET", "/session", { host: HOST })))!.body!);
    expect(body.session).toBeNull();
  });

  it("refuses non-loopback hosts and cross-site reads", async () => {
    for (const host of ["evil.example:3401", "127.0.0.1", "127.0.0.1.evil.example:80", ""]) {
      expect((await api.handle(request("GET", "/session", { host })))?.status).toBe(403);
    }
    expect((await api.handle(request("GET", "/session", { host: "localhost:3401" })))?.status).toBe(200);
    expect((await api.handle(request("GET", "/session", { host: "[::1]:3401" })))?.status).toBe(200);
    expect((await api.handle(request("GET", "/session", { host: HOST, origin: "http://evil.example" })))?.status).toBe(403);
    expect((await api.handle(request("GET", "/session", { host: HOST, "sec-fetch-site": "cross-site" })))?.status).toBe(403);
  });
});

describe("local API: PATCH", () => {
  it("rejects invalid patches with 422 and leaves the file untouched", async () => {
    const rev = await currentRev();
    const before = await readFile(join(root, FILE), "utf8");
    for (const value of [{ body: 1 }, { icon: "<svg>" }, { id: "x" }, { props: [{ key: "x" }] }, { path: "/foo/" }, { title: "x" }]) {
      const res = await patchPage(rev, value);
      expect(res?.status, JSON.stringify(value)).toBe(422);
      expect(JSON.parse(res!.body!).message).toBeTruthy();
    }
    for (const body of ["{", "[]", { pages: "x" }, { pages: [{ id: "home" }], extra: 1 }, { pages: [], settings: "x" }, {}]) {
      const res = await api.handle(request("PATCH", "/project?file=" + FILE, writeHeaders(rev), body));
      expect(res?.status, JSON.stringify(body)).toBe(422);
    }
    expect(await readFile(join(root, FILE), "utf8")).toBe(before);
  });

  it("serializes concurrent saves: one 200 and one 412", async () => {
    const rev = await currentRev();
    const [a, b] = await Promise.all([
      patchPage(rev, { body: "## 日本語", icon: null, props: [{ key: "x", value: [true] }] }),
      patchPage(rev, { body: "stale" }),
    ]);
    // Both requests carry the same revision; whichever reaches the write queue first wins.
    expect([a?.status, b?.status].sort()).toEqual([200, 412]);
    const winner = a?.status === 200 ? a : b;
    const saved = await onDisk();
    if (winner === a) {
      expect(saved.root.body).toBe("## 日本語");
      expect(saved.root.icon).toBeUndefined();
      expect(saved.root.props[0].value).toEqual([true]);
    } else {
      expect(saved.root.body).toBe("stale");
    }
    const tag = winner!.headers!.etag;
    expect(JSON.parse(winner!.body!).rev).toBe(tag);
    expect(tag).toBe(await currentRev());
    expect((await patchPage(tag, { icon: "synth" }))?.status).toBe(200);
    expect((await onDisk()).root.icon).toBe("synth");
  });

  it("removes the note with body null and keeps unrelated data, order and mode", async () => {
    const res = await patchPage(await currentRev(), { body: null });
    expect(res?.status).toBe(200);
    const text = await readFile(join(root, FILE), "utf8");
    const saved = JSON.parse(text);
    expect(saved.root.body).toBeUndefined();
    expect(saved.extra).toEqual({ kept: true });
    expect(Object.keys(saved)).toEqual(["version", "name", "extra", "root"]);
    expect(saved.root.props.map((p: { key: string }) => p.key)).toEqual(["b", "a"]);
    expect(text.endsWith("}\n")).toBe(true);
    expect((await stat(join(root, FILE))).mode & 0o777).toBe(0o640);
    expect((await readdir(join(root, "planner"))).filter((n) => n.endsWith(".tmp"))).toEqual([]);
  });

  it("validates settings changes with the project", async () => {
    let rev = await currentRev();
    const strict = await api.handle(
      request("PATCH", "/project?file=" + FILE, writeHeaders(rev), { pages: [], settings: { allowUnknown: false } }),
    );
    expect(strict?.status).toBe(422);
    const ok = await api.handle(
      request("PATCH", "/project?file=" + FILE, writeHeaders(rev), {
        settings: {
          allowUnknown: false,
          properties: [
            { key: "renamed", type: "number" },
            { key: "a", type: "number" },
          ],
        },
        pages: [
          {
            id: "home",
            props: [
              { key: "renamed", value: 1 },
              { key: "a", value: 2 },
            ],
          },
        ],
      }),
    );
    expect(ok?.status).toBe(200);
    const saved = await onDisk();
    expect(Object.keys(saved)).toEqual(["version", "name", "extra", "settings", "root"]);
    expect(saved.settings.allowUnknown).toBe(false);
    rev = ok!.headers!.etag;
    const removed = await api.handle(request("PATCH", "/project?file=" + FILE, writeHeaders(rev), { settings: null }));
    expect(removed?.status).toBe(200);
    expect((await onDisk()).settings).toBeUndefined();
  });

  it("requires If-Match (428) and a current revision (412)", async () => {
    expect((await patchPage("", { body: "x" }))?.status).toBe(428);
    expect((await patchPage('"stale"', { body: "x" }))?.status).toBe(412);
  });

  it("detects a file changed behind the client", async () => {
    const rev = await currentRev();
    await writeFile(join(root, FILE), JSON.stringify({ ...initial, name: "edited elsewhere" }));
    expect((await patchPage(rev, { body: "x" }))?.status).toBe(412);
    expect((await onDisk()).name).toBe("edited elsewhere");
  });

  it("refuses missing session, wrong origin, wrong host and wrong content type with 403", async () => {
    const rev = await currentRev();
    const cases: Record<string, string>[] = [
      { "x-zwp-session": "" },
      { "x-zwp-session": "nope" },
      { origin: "http://evil.example" },
      { origin: "" },
      { host: "evil.example:3401", origin: "http://evil.example:3401" },
      { "content-type": "text/plain" },
    ];
    for (const extra of cases) {
      const headers = writeHeaders(rev, extra);
      for (const [key, value] of Object.entries(extra)) if (value === "") delete headers[key as keyof typeof headers];
      const res = await api.handle(request("PATCH", "/project?file=" + FILE, headers, { pages: [{ id: "home", body: "x" }] }));
      expect(res?.status, JSON.stringify(extra)).toBe(403);
    }
    expect((await onDisk()).root.body).toBe("note");
  });

  it("refuses every write when allowEdit is false (re-read per request)", async () => {
    const rev = await currentRev();
    await writeConfig({ allowEdit: false });
    expect((await patchPage(rev, { body: "x" }))?.status).toBe(403);
    expect((await api.handle(request("PUT", "/project?file=" + FILE, writeHeaders(rev), initial)))?.status).toBe(403);
    await writeConfig({ allowEdit: true });
    expect((await patchPage(rev, { body: "x" }))?.status).toBe(200);
  });

  it("refuses unknown files, traversal and absolute paths", async () => {
    const rev = await currentRev();
    const statusFor = async (file: string) =>
      (
        await api.handle(
          request("PATCH", "/project?file=" + encodeURIComponent(file), writeHeaders(rev), { pages: [{ id: "home", body: "x" }] }),
        )
      )?.status;
    expect(await statusFor("planner/unknown.json")).toBe(404);
    expect(await statusFor("../outside.json")).toBe(400);
    expect(await statusFor("planner/../planner/sitemap.json")).toBe(400);
    expect(await statusFor("/etc/passwd.json")).toBe(400);
    expect(await statusFor("")).toBe(400);
  });

  it("refuses a symlinked project file that escapes the root", async () => {
    const outside = await mkdtemp(join(tmpdir(), "zwp-outside-"));
    try {
      await writeFile(join(outside, "target.json"), JSON.stringify(initial));
      await rm(join(root, FILE));
      await symlink(join(outside, "target.json"), join(root, FILE));
      expect((await api.handle(request("GET", "/project?file=" + FILE, { host: HOST })))?.status).toBe(403);
      expect((await patchPage('"x"', { body: "x" }))?.status).toBe(403);
      expect(JSON.parse(await readFile(join(outside, "target.json"), "utf8")).root.body).toBe("note");
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it("accepts a whole project at the collection limit", async () => {
    const rev = await currentRev();
    const pages = Array.from({ length: MAX_COLLECTION_PAGES }, (_, i) => ({
      id: `fn-${i}`,
      title: `Field Note ${i}`,
      path: `/field-notes/${i}/`,
      body: "Note ".repeat(200),
    }));
    const project = {
      version: 2,
      name: "Field Notes",
      root: { id: "home", title: "Home", path: "/", collections: [{ id: "articles", title: "Articles", pages }] },
    };
    expect(Buffer.byteLength(JSON.stringify(project))).toBeGreaterThan(4 * 1024 * 1024);
    const res = await api.handle(request("PUT", "/project?file=" + FILE, writeHeaders(rev), project));
    expect(res?.status).toBe(200);
    expect((await onDisk()).root.collections[0].pages).toHaveLength(MAX_COLLECTION_PAGES);
  });

  it("refuses oversized bodies with 413", async () => {
    const rev = await currentRev();
    const res = await patchPage(rev, { body: "x".repeat(MAX_BODY_BYTES + 10) });
    expect(res?.status).toBe(413);
  });
});

describe("local API: PUT (whole project import)", () => {
  it("replaces the project after validation", async () => {
    const rev = await currentRev();
    const next = { version: 2, name: "imported", root: { id: "top", title: "Top", path: "/" } };
    expect((await api.handle(request("PUT", "/project?file=" + FILE, writeHeaders(rev), { ...next, version: 3 })))?.status).toBe(422);
    const res = await api.handle(request("PUT", "/project?file=" + FILE, writeHeaders(rev), next));
    expect(res?.status).toBe(200);
    expect(await onDisk()).toEqual(next);
    expect((await api.handle(request("PUT", "/project?file=" + FILE, writeHeaders(rev), next)))?.status).toBe(412);
  });
});

describe("local API: routing", () => {
  it("returns 404 and 405 for unknown routes and methods", async () => {
    expect((await api.handle(request("GET", "/nope", { host: HOST })))?.status).toBe(404);
    expect((await api.handle(request("DELETE", "/project?file=" + FILE, { host: HOST })))?.status).toBe(405);
    expect((await api.handle(request("POST", "/session", { host: HOST })))?.status).toBe(405);
  });
});
