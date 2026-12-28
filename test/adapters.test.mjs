import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  adaptHookPayload,
  adaptCursorAfterAgentResponse,
  adaptCursorStop,
} from "../lib/adapters/index.mjs";

const fixtures = fileURLToPath(new URL("../test/fixtures/", import.meta.url));

async function load(name) {
  return JSON.parse(await readFile(path.join(fixtures, name), "utf8"));
}

test("cursor afterAgentResponse maps tokens and drops text", async () => {
  const payload = await load("cursor-afterAgentResponse.json");
  const row = adaptCursorAfterAgentResponse(payload, { hookEvent: "afterAgentResponse" });
  assert.ok(row);
  assert.equal(row.rid, "orca-cursor-gen-abc-123");
  assert.equal(row.agent, "cursor");
  assert.equal(row.model, "composer-2.5");
  assert.equal(row.in, 1200);
  assert.equal(row.out, 400);
  assert.equal(row.cache_read, 8000);
  assert.equal(row.session, "conv-xyz");
  assert.equal("text" in row, false);
});

test("preToolUse-shaped payload is skipped", async () => {
  const payload = await load("cursor-preToolUse.json");
  assert.equal(adaptHookPayload(payload), null);
});

test("afterAgentThought without tokens is skipped", async () => {
  const payload = await load("cursor-afterAgentThought.json");
  assert.equal(adaptHookPayload(payload), null);
});

test("registry returns adapter id", async () => {
  const payload = await load("cursor-afterAgentResponse.json");
  const result = adaptHookPayload(payload);
  assert.equal(result?.adapterId, "cursor-afterAgentResponse");
});

test("cursor stop completed maps tokens", async () => {
  const payload = await load("cursor-stop-completed.json");
  const row = adaptCursorStop(payload, { hookEvent: "stop" });
  assert.ok(row);
  assert.equal(row.rid, "orca-cursor-gen-stop-99");
  assert.equal(row.in, 500);
  assert.equal(row.source, "cursor-stop");
});

test("cursor stop aborted is skipped", async () => {
  const payload = await load("cursor-stop-aborted.json");
  assert.equal(adaptCursorStop(payload, { hookEvent: "stop" }), null);
  assert.equal(adaptHookPayload(payload, { hookEvent: "stop" }), null);
});