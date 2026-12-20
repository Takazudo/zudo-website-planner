// zfb 10's bundler resolves `@takazudo/zfb/content` and `@takazudo/zfb-runtime/*`
// from the project directory. npm workspaces hoist those packages to the repo
// root, so `apps/demo` can miss a local copy even though Node itself walks up
// to the workspace root. Recreate the nested links the demo build needs after
// every install.
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const packages = ["@takazudo/zfb", "@takazudo/zfb-runtime"];

for (const name of packages) {
  const source = join(root, "node_modules", name);
  const destination = join(root, "apps/demo/node_modules", name);

  if (!existsSync(source)) {
    console.error(`ensure-workspace-zfb: root ${name} is missing; run npm ci first.`);
    process.exit(1);
  }

  mkdirSync(dirname(destination), { recursive: true });
  if (existsSync(destination)) {
    const stat = lstatSync(destination);
    if (stat.isSymbolicLink() || stat.isDirectory()) continue;
  }

  symlinkSync(relative(dirname(destination), source), destination, "dir");
}
