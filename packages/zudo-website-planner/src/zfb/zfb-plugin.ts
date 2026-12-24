import { definePlugin } from "@takazudo/zfb/plugins";
import { join } from "node:path";
import type { BootData } from "../app/boot.js";
import { buildIconCatalog, buildUiIcons } from "./icons.js";
import { createLocalApi } from "./local-api.js";
import { CONFIG_FILE, readAppConfig, readProjectFiles, VALIDATE_HINT } from "./project-files.js";

import { BOOT_MODULE } from "./constants.js";

/**
 * ZFB integration. Build output gets a static boot module with the app config,
 * icon catalog and project data. `zfb dev` gets the same module without project
 * data plus the guarded local editing API; published output never contains it.
 */
export default definePlugin({
  name: "zudo-website-planner",
  async setup({ command, projectRoot, addVirtualModule }) {
    const environment = command === "dev" ? "local" : "published";
    const config = await readAppConfig(projectRoot).catch((error: Error) => {
      throw new Error(error.message + "\n" + VALIDATE_HINT);
    });
    const icons = await buildIconCatalog(config.icons.family);
    const projects =
      environment === "published"
        ? await readProjectFiles(
            projectRoot,
            config.projects.map(({ file }) => file),
          )
        : [];
    const boot: BootData = { environment, config, icons, uiIcons: await buildUiIcons(), projects };
    addVirtualModule(BOOT_MODULE, () => `export default ${JSON.stringify(boot)};`, { watchFiles: [join(projectRoot, CONFIG_FILE)] });
  },
  async devMiddleware({ projectRoot, register, logger }) {
    const api = await createLocalApi({ projectRoot, logger });
    register(api.basePath, api.handle);
  },
});
