// Copies only the approved static demo output into apps/demo/public-dist for deployment.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = join(root, "apps/demo/dist");
const target = join(root, "apps/demo/public-dist");

const allowed = [/^index\.html$/, /^assets\/[\w.-]+\.(js|css)$/];
const forbiddenText = [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, /CLOUDFLARE_API_TOKEN\s*[=:]/];

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [relative(source, path).split(sep).join("/")];
  });
}

if (!existsSync(join(source, "index.html"))) {
  console.error("apps/demo/dist/index.html がありません。先に npm run build を実行してください。");
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

const copied = [];
const skipped = [];
for (const file of walk(source)) {
  if (!allowed.some((pattern) => pattern.test(file))) {
    skipped.push(file);
    continue;
  }
  const text = readFileSync(join(source, file), "utf8");
  const hit = forbiddenText.find((pattern) => pattern.test(text));
  if (hit) {
    console.error(`公開出力に含めてはいけない内容があります: ${file} (${hit})`);
    process.exit(1);
  }
  mkdirSync(join(target, file, ".."), { recursive: true });
  cpSync(join(source, file), join(target, file));
  copied.push(file);
}

const html = readFileSync(join(target, "index.html"), "utf8");
if (!html.includes('id="zwp-boot"')) {
  console.error("index.html に起動データがありません。");
  process.exit(1);
}

// Cloudflare Workers static assets reads _headers from the assets directory.
writeFileSync(
  join(target, "_headers"),
  [
    "/*",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "  X-Frame-Options: DENY",
    "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "",
  ].join("\n"),
);

console.log(`公開対象: ${copied.length} ファイル`);
for (const file of copied) console.log(`  + ${file}`);
for (const file of skipped) console.log(`  - ${file} (除外)`);
