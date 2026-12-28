import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const FILES = [
  "package.json",
  "page/index.html",
  "page/boot.js",
  "ui/app.html",
  "ui/app.js",
];

const BAD = /\uFFFD|\u04B1|ï¿½/;

test("tracked UI strings are clean UTF-8 without mojibake", async () => {
  for (const rel of FILES) {
    const buf = await readFile(path.join(ROOT, rel));
    const text = buf.toString("utf8");
    assert.ok(!BAD.test(text), `${rel} contains mojibake or replacement chars`);
    if (rel === "package.json") {
      const pkg = JSON.parse(text);
      assert.match(pkg.magpie.summary.zh, /Magpie/);
      assert.match(pkg.magpie.page.titles.zh, /官方/);
    }
  }
});