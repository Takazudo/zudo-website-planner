// Adds Cloudflare Workers static-asset control files to dist/ after zfb build.
import { existsSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
if (!existsSync(dist + "index.html")) {
  console.error("dist/index.html is missing. Run zfb build first.");
  process.exit(1);
}

// Build-internal route manifest; not part of the public site.
writeFileSync(dist + ".assetsignore", ["__zfb", ""].join("\n"));

writeFileSync(
  dist + "_headers",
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
console.log("dist: wrote .assetsignore and _headers");
