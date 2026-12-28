import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import {
  readIncrementalLines,
  processLogLines,
  scanCursorLogs,
  loadCursorLogState,
  saveCursorLogState,
} from "../lib/cursor-log-scanner.mjs";
import { appendLedgerLine } from "../lib/append-ledger.mjs";
import { ridForTurn } from "../lib/cursor-log-parse.mjs";
import { clearStoreModelCache } from "../lib/cursor-store-model.mjs";

const FIX = fileURLToPath(new URL("./fixtures/", import.meta.url));

async function tmpDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), "magpie-log-scan-"));
}

test("incremental offset resumes partial line and handles truncation", async () => {
  const dir = await tmpDir();
  const file = path.join(dir, "session-a.log");
  const part1 = '[2026-12-28T00:00:00.000Z] structured-log.info {"message":"agent_cli.turn.outcome","metadata":{"outcome":"success","request_id":"r1","input_tokens":"1","output_tokens":"2"}}\n';
  const part2 = '[2026-12-28T00:00:01.000Z] structured-log.info {"message":"agent_cli.turn.outcome","metadata":{"outcome":"success","request_id":"r2","input_tokens":"3","output_tokens":"4"}}\n';
  await fs.writeFile(file, part1.slice(0, -20), "utf8");
  let r = await readIncrementalLines(file, 0);
  assert.equal(r.lines.length, 0);
  assert.equal(r.offset, 0);
  await fs.appendFile(file, part1.slice(-20) + part2, "utf8");
  r = await readIncrementalLines(file, 0);
  assert.equal(r.lines.length, 2);
  const stateOff = r.offset;
  await fs.writeFile(file, part2, "utf8");
  r = await readIncrementalLines(file, stateOff);
  assert.equal(r.lines.length, 1);
  assert.equal(r.offset, Buffer.byteLength(part2, "utf8"));
  await fs.rm(dir, { recursive: true, force: true });
});

test("dedupe across rescans and existing ledger rids", async () => {
  clearStoreModelCache();
  const dir = await tmpDir();
  const logDir = path.join(dir, "logs");
  await fs.mkdir(logDir, { recursive: true });
  const ledger = path.join(dir, "ledger.jsonl");
  const logFile = path.join(logDir, "session-1.log");
  const line =
    '[2026-12-28T06:55:16.864Z] structured-log.info {"message":"agent_cli.turn.outcome","metadata":{"outcome":"success","request_id":"dedupe-1","conversation_id":"c1","input_tokens":"10","output_tokens":"5","surface":"headless"}}\n';
  await fs.writeFile(logFile, line, "utf8");
  const rid = ridForTurn("dedupe-1");
  await appendLedgerLine({ rid, t: new Date().toISOString(), model: "x", in: 1, out: 1 }, ledger);

  const r1 = await scanCursorLogs({ ledgerPath: ledger, cursorLogDirs: [logDir], providerLabel: "orca-official" });
  assert.equal(r1.newRecords, 0);

  await fs.unlink(ledger + ".cursor-log-state.json").catch(() => {});
  const r2 = await scanCursorLogs({ ledgerPath: ledger, cursorLogDirs: [logDir] });
  assert.equal(r2.newRecords, 0);

  await fs.rm(dir, { recursive: true, force: true });
});

test("model resolution from same-log cli.request.create", async () => {
  const known = new Set();
  const lines = [
    '[2026-12-28T06:55:10.000Z] analytics.track {"eventName":"cli.request.create","props":{"model":"composer-2.5","conversationId":"conv-abc"}}',
    '[2026-12-28T06:55:16.864Z] structured-log.info {"message":"agent_cli.turn.outcome","metadata":{"outcome":"success","request_id":"m1","conversation_id":"conv-abc","input_tokens":"1","output_tokens":"2"}}',
  ];
  const { records } = await processLogLines(lines, new Map(), { providerLabel: "orca-official" }, known);
  assert.equal(records.length, 1);
  assert.equal(records[0].model, "composer-2.5");
});

test("model resolution from store.db fixture path", async () => {
  clearStoreModelCache();
  const known = new Set();
  const storeRoot = path.join(FIX, "cursor-config");
  const conv = "fixture-conv-id";
  const storePath = path.join(storeRoot, "acp-sessions", conv, "store.db");
  await fs.mkdir(path.dirname(storePath), { recursive: true });
  await fs.copyFile(path.join(FIX, "store-model.db"), storePath);
  const lines = [
    `[2026-12-28T06:55:16.864Z] structured-log.info {"message":"agent_cli.turn.outcome","metadata":{"outcome":"success","request_id":"s1","conversation_id":"${conv}","input_tokens":"1","output_tokens":"2"}}`,
  ];
  const { records } = await processLogLines(
    lines,
    new Map(),
    { providerLabel: "orca-official", cursorConfigDir: storeRoot },
    known,
  );
  assert.equal(records[0].model, "composer-2.5-fast");
});

test("cursor log state save and load roundtrip", async () => {
  const dir = await tmpDir();
  const ledger = path.join(dir, "l.jsonl");
  await saveCursorLogState(ledger, { "/a.log": 99 });
  const st = await loadCursorLogState(ledger);
  assert.equal(st.files["/a.log"], 99);
  await fs.rm(dir, { recursive: true, force: true });
});