import { randomBytes, timingSafeEqual } from "node:crypto";
import { isSafeProjectFile, type AppConfig } from "../config/index.js";
import { createLocalStore, LocalStoreError, parsePatch } from "./local-store.js";
import { readAppConfig } from "./project-files.js";

/** Minimal request/response shapes of the ZFB dev middleware contract. */
export interface DevRequest {
  method: string;
  url: string;
  /** Lower-cased header names. */
  headers: Record<string, string>;
  body?: string;
}
export interface DevResponse {
  status: number;
  headers?: Record<string, string>;
  body?: string;
}

export const LOCAL_API_BASE = "/__zwp/api";
export const SESSION_HEADER = "x-zwp-session";
/**
 * Upper bound for a patch or whole-project body (bytes). Sized for a project at the page and
 * collection limits (500 drawn nodes plus 5,000 collection pages), which an import or a property
 * rename sends in one request.
 */
export const MAX_BODY_BYTES = 32 * 1024 * 1024;

const LOOPBACK_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/;

const json = (status: number, value: unknown, headers: Record<string, string> = {}): DevResponse => ({
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  body: JSON.stringify(value),
});
const error = (status: number, message: string, headers?: Record<string, string>) => json(status, { message }, headers);

function sameSecret(given: string | undefined, expected: string): boolean {
  if (typeof given !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface LocalApiOptions {
  projectRoot: string;
  logger?: { warn?: (message: string) => void } | unknown;
  /** Fixed session for tests. Defaults to a fresh random value per process. */
  session?: string;
}

/**
 * The guarded local editing API that `zfb dev` mounts at /__zwp/api.
 * Reads require a loopback Host; writes additionally require the same-origin
 * Origin, the per-process session, JSON content, a current If-Match and
 * allowEdit=true in planner.config.json (re-read on every request).
 * ZFB does not pass the client's address to dev middleware, so it cannot be checked here.
 * Keeping other machines out relies on `zfb dev --host 127.0.0.1`.
 */
export async function createLocalApi({ projectRoot, logger, session: fixedSession }: LocalApiOptions) {
  const session = fixedSession ?? randomBytes(32).toString("hex");
  const store = createLocalStore(projectRoot);
  const warn = (message: string) => (logger as { warn?: (message: string) => void } | undefined)?.warn?.(message);

  function configuredFile(config: AppConfig, file: string | null): string {
    if (!file || !isSafeProjectFile(file)) throw new LocalStoreError(400, "file を指定してください。");
    if (!config.projects.some((p) => p.file === file)) throw new LocalStoreError(404, "設定にないファイルです。");
    return file;
  }

  async function handle(req: DevRequest): Promise<DevResponse | undefined> {
    const headers = req.headers ?? {};
    const host = headers.host ?? "";
    if (!LOOPBACK_HOST.test(host)) return error(403, "Local requests only");
    // Browsers label cross-site requests; a same-origin page never sends these values.
    const fetchSite = headers["sec-fetch-site"];
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return error(403, "Local requests only");
    if (headers.origin && headers.origin !== "http://" + host) return error(403, "Local requests only");

    const url = new URL(req.url, "http://" + host);
    const route = url.pathname.slice(LOCAL_API_BASE.length) || "/";
    try {
      const config = await readAppConfig(projectRoot);
      if (route === "/session") {
        if (req.method !== "GET") return error(405, "Method not allowed", { allow: "GET" });
        const snapshots = await Promise.all(config.projects.map(({ file }) => store.read(file).then((s) => ({ file, ...s }))));
        return json(200, {
          session: config.allowEdit ? session : null,
          projects: snapshots.map(({ file, project }) => ({ file, project })),
          revisions: Object.fromEntries(snapshots.map(({ file, rev }) => [file, rev])),
        });
      }
      if (route !== "/project") return error(404, "Not found");
      if (req.method === "GET") {
        const file = configuredFile(config, url.searchParams.get("file"));
        const { project, rev } = await store.read(file);
        return json(200, { project, rev }, { etag: rev });
      }
      if (req.method !== "PATCH" && req.method !== "PUT") return error(405, "Method not allowed", { allow: "GET, PATCH, PUT" });

      if (!config.allowEdit) return error(403, "このプロジェクトでは編集が許可されていません。");
      const contentType = (headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
      if (headers.origin !== "http://" + host || !sameSecret(headers[SESSION_HEADER], session) || contentType !== "application/json")
        return error(403, "編集できません。ページを再読み込みしてください。");
      const file = configuredFile(config, url.searchParams.get("file"));
      const ifMatch = headers["if-match"];
      if (!ifMatch) return error(428, "バージョンが必要です。");
      if (Buffer.byteLength(req.body ?? "", "utf8") > MAX_BODY_BYTES) return error(413, "変更が大きすぎます。");
      let body: unknown;
      try {
        body = JSON.parse(req.body ?? "");
      } catch {
        return error(422, "変更内容を JSON として読めません。");
      }
      const result = req.method === "PATCH" ? await store.patch(file, ifMatch, parsePatch(body)) : await store.replace(file, ifMatch, body);
      return json(200, { rev: result.rev }, { etag: result.rev });
    } catch (caught) {
      if (caught instanceof LocalStoreError) return error(caught.status, caught.message);
      warn("[zudo-website-planner] local API: " + (caught as Error).message);
      return error(500, "planner.config.json またはプロジェクトファイルを確認してください。");
    }
  }

  return { basePath: LOCAL_API_BASE, session, handle };
}
