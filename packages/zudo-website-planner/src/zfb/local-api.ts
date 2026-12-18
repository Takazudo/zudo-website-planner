import { randomBytes } from "node:crypto";
import { readAppConfig, readProjectFile } from "./project-files.js";

/** Minimal request/response shapes of the ZFB dev middleware contract. */
export interface DevRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string;
}
export interface DevResponse {
  status: number;
  headers?: Record<string, string>;
  body?: string;
}

export const LOCAL_API_BASE = "/__zwp/api";

const json = (status: number, value: unknown, headers: Record<string, string> = {}): DevResponse => ({
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  body: JSON.stringify(value),
});

/** Placeholder until the persistence task lands: read-only session endpoint. */
export async function createLocalApi({ projectRoot }: { projectRoot: string; logger?: unknown }) {
  const session = randomBytes(32).toString("hex");
  return {
    basePath: LOCAL_API_BASE,
    async handle(req: DevRequest): Promise<DevResponse | undefined> {
      const config = await readAppConfig(projectRoot);
      if (req.method !== "GET") return json(405, { message: "Method not allowed" });
      const projects = await Promise.all(
        config.projects.map(async ({ file }) => ({ file, project: (await readProjectFile(projectRoot, file)).project })),
      );
      return json(200, { session: config.allowEdit ? session : null, projects, revisions: {} });
    },
  };
}
