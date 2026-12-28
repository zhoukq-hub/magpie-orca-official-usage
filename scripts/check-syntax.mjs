import { readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

async function collectJs(dir) {
  const names = await readdir(dir);
  return names.filter((n) => n.endsWith(".mjs")).map((n) => path.join(dir, n));
}

const files = [
  path.join(ROOT, "index.mjs"),
  path.join(ROOT, "ui", "app.js"),
  path.join(ROOT, "page", "boot.js"),
  ...(await collectJs(path.join(ROOT, "lib"))),
  ...(await collectJs(path.join(ROOT, "scripts"))),
];

let failed = false;
for (const f of files) {
  const r = spawnSync(process.execPath, ["--check", f], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(r.stderr || r.stdout);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);