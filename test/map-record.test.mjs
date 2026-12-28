import test from "node:test";
import assert from "node:assert/strict";
import { mapLedgerToMagpie } from "../lib/map-record.mjs";

test("maps ledger line to magpie ingest record", () => {
  const row = mapLedgerToMagpie({
    rid: "orca-cursor-abc",
    t: "2026-12-28T04:00:00.000Z",
    agent: "cursor",
    model: "composer-2.5",
    in: 10,
    out: 5,
    cache_read: 3,
    source: "orca-hook",
  });
  assert.equal(row.provider, "orca-official");
  assert.equal(row.agent, "cursor");
  assert.equal(row.rid, "orca-cursor-abc");
  assert.equal(row.in, 10);
  assert.equal(row.cache_read, 3);
  assert.equal(row.status, 200);
});

test("accepts snake_case token fields", () => {
  const row = mapLedgerToMagpie({
    rid: "x",
    t: 1735363200,
    model: "gpt",
    input_tokens: 1,
    output_tokens: 2,
    cached_input_tokens: 9,
  });
  assert.equal(row.in, 1);
  assert.equal(row.out, 2);
  assert.equal(row.cache_read, 9);
  assert.match(row.t, /^\d{4}-\d{2}-\d{2}T/);
});

test("mapLedgerToMagpie preserves ttft_ms cache_write and status", () => {
  const row = mapLedgerToMagpie({
    rid: "cursor-turn-1",
    t: "2026-12-28T04:00:00.000Z",
    agent: "cursor",
    model: "composer-2.5-fast",
    in: 10,
    out: 5,
    cache_write: 7,
    ttft_ms: 2200,
    ms: 3000,
    status: 200,
  });
  assert.equal(row.ttft_ms, 2200);
  assert.equal(row.cache_write, 7);
  assert.equal(row.ms, 3000);
  assert.equal(row.status, 200);
  assert.equal(row.model, "composer-2.5-fast");
});