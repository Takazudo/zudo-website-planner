// Publishes the planner's JSON Schema at the URL its $id names, so editors can resolve it.
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = fileURLToPath(new URL("../../../packages/zudo-website-planner/schema/sitemap.schema.json", import.meta.url));
const targetDir = fileURLToPath(new URL("../public/schema/", import.meta.url));
const schema = JSON.parse(readFileSync(source, "utf8"));
const name = new URL(schema.$id).pathname.split("/").pop();

mkdirSync(targetDir, { recursive: true });
copyFileSync(source, targetDir + name);
console.log(`schema: public/schema/${name}`);
