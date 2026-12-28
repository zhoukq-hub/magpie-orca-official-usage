import test from "node:test";
import assert from "node:assert/strict";
import {
  parseStructuredLogLine,
  parseTurnOutcome,
  parseAnalyticsCreate,
  modelNameFromStoreBytes,
  ridForTurn,
} from "../lib/cursor-log-parse.mjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FIX = fileURLToPath(new URL("./fixtures/", import.meta.url));

test("parses turn.outcome with string numeric fields", () => {
  const line =
    '[2026-12-28T06:55:16.864Z] structured-log.info {"key":"agent_cli","message":"agent_cli.turn.outcome","metadata":{"turn_type":"new","request_id":"c849d193","conversation_id":"976b55ad","surface":"headless","outcome":"success","input_tokens":"9230","output_tokens":"31","cache_read_tokens":"4736","cache_write_tokens":"12","duration_ms":"3064","ttft_ms":"2261"}}';
  const parsed = parseStructuredLogLine(line);
  assert.ok(parsed);
  const out = parseTurnOutcome(parsed.obj);
  assert.equal(out.request_id, "c849d193");
  assert.equal(out.input_tokens, 9230);
  assert.equal(out.cache_write_tokens, 12);
  assert.equal(out.ttft_ms, 2261);
  assert.equal(out.duration_ms, 3064);
  assert.equal(ridForTurn(out.request_id), "cursor-turn-c849d193");
});

test("skips non-success outcome by default", () => {
  const obj = {
    message: "agent_cli.turn.outcome",
    metadata: {
      outcome: "error",
      request_id: "x",
      input_tokens: "1",
      output_tokens: "0",
    },
  };
  assert.equal(parseTurnOutcome(obj), null);
  assert.ok(parseTurnOutcome(obj, { allowNonSuccess: true }));
});

test("parses cli.request.create analytics line", () => {
  const line =
    '[2026-12-28T06:55:10.000Z] analytics.track {"eventName":"cli.request.create","props":{"model":"composer-2.5","conversationId":"976b55ad"}}';
  const { obj } = parseStructuredLogLine(line);
  const create = parseAnalyticsCreate(obj);
  assert.equal(create.conversationId, "976b55ad");
  assert.equal(create.model, "composer-2.5");
});

test("modelName from store.db bytes", async () => {
  const buf = await readFile(path.join(FIX, "store-model.db"));
  assert.equal(modelNameFromStoreBytes(buf), "composer-2.5-fast");
});