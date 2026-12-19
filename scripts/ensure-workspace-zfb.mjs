// zfb 10's bundler resolves `@takazudo/zfb/content` from the project directory.
// npm workspaces hoist the root `@takazudo/zfb` install, so `apps/demo` can miss a
// local copy even though Node itself walks up to the workspace root. Recreate the
// nested link the demo build needs after every install.
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = join(root, "node_modules/@takazudo/zfb");
const destination = join(root, "apps/demo/node_modules/@takazudo/zfb");

if (!existsSync(source)) {
  console.error("ensure-workspace-zfb: root @takazudo/zfb is missing; run npm ci first.");
  process.exit(1);
}

mkdirSync(dirname(destination), { recursive: true });
if (existsSync(destination)) {
  const stat = lstatSync(destination);
  if (stat.isSymbolicLink() || stat.isDirectory()) process.exit(0);
}

symlinkSync(relative(dirname(destination), source), destination, "dir");
