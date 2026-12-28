import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { appendLedgerLine } from "./append-ledger.mjs";
import { readAllLedgerLines } from "./ledger-view.mjs";
import {
  parseStructuredLogLine,
  parseTurnOutcome,
  parseAnalyticsCreate,
  ridForTurn,
} from "./cursor-log-parse.mjs";
import { resolveModelFromStore } from "./cursor-store-model.mjs";

const LOG_DIR_RE = /^cursor-agent-logs-/;

/** @type {{ at: string, scannedFiles: number, newRecords: number, skipped: number, errors: string[] } | null} */
let lastScanResult = null;
let scanning = false;

export function getLastScanResult() {
  return lastScanResult;
}

function cursorLogStatePath(ledgerPath) {
  return `${ledgerPath}.cursor-log-state.json`;
}

/**
 * @param {string} ledgerPath
 */
export async function loadCursorLogState(ledgerPath) {
  const file = cursorLogStatePath(ledgerPath);
  try {
    const raw = await fs.readFile(file, "utf8");
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return { version: 1, files: {} };
    const files = data.files && typeof data.files === "object" ? data.files : {};
    /** @type {Record<string, number>} */
    const out = {};
    for (const [k, v] of Object.entries(files)) {
      const off = typeof v === "object" && v && "offset" in v ? Number(v.offset) : Number(v);
      if (Number.isFinite(off) && off >= 0) out[k] = off;
    }
    return { version: 1, files: out };
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "ENOENT") {
      return { version: 1, files: {} };
    }
    throw e;
  }
}

/**
 * @param {string} ledgerPath
 * @param {Record<string, number>} files
 */
export async function saveCursorLogState(ledgerPath, files) {
  const file = cursorLogStatePath(ledgerPath);
  const tmp = `${file}.tmp-${process.pid}`;
  const payload = JSON.stringify(
    { version: 1, files: Object.fromEntries(Object.entries(files).map(([k, off]) => [k, { offset: off }])), updatedAt: new Date().toISOString() },
    null,
    0,
  );
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(tmp, payload, "utf8");
  await fs.rename(tmp, file);
}

/**
 * @param {{ ledgerPath?: string, cursorLogDirs?: string[], providerLabel?: string, allowNonSuccess?: boolean, cursorConfigDir?: string }} cfg
 */
export async function discoverLogDirs(cfg = {}) {
  /** @type {string[]} */
  const dirs = [];
  const extra = cfg.cursorLogDirs || parseEnvLogDirs(process.env.CURSOR_AGENT_LOG_DIRS);
  for (const d of extra) {
    if (d) dirs.push(path.resolve(d));
  }
  if (!cfg.cursorLogDirs && !process.env.CURSOR_AGENT_LOG_DIRS) {
    const tmp = os.tmpdir();
    try {
      const entries = await fs.readdir(tmp, { withFileTypes: true });
      for (const ent of entries) {
        if (ent.isDirectory() && LOG_DIR_RE.test(ent.name)) {
          dirs.push(path.join(tmp, ent.name));
        }
      }
    } catch {
      // ignore
    }
  }
  return [...new Set(dirs)];
}

function parseEnvLogDirs(raw) {
  if (!raw || !String(raw).trim()) return [];
  return String(raw)
    .split(/[;,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * @param {string} ledgerPath
 */
export async function loadKnownRids(ledgerPath) {
  const lines = await readAllLedgerLines(ledgerPath);
  const set = new Set();
  for (const l of lines) {
    if (l.rid) set.add(String(l.rid));
  }
  return set;
}

/**
 * Incremental read chunk; returns lines and new offset.
 * @param {string} filePath
 * @param {number} offset
 */
export async function readIncrementalLines(filePath, offset) {
  let st;
  try {
    st = await fs.stat(filePath);
  } catch (e) {
    return { lines: [], offset, error: String(e?.message || e) };
  }
  if (st.size < offset) offset = 0;
  if (st.size === offset) return { lines: [], offset };

  const fd = await fs.open(filePath, "r");
  try {
    const toRead = st.size - offset;
    const buf = Buffer.allocUnsafe(toRead);
    await fd.read(buf, 0, toRead, offset);
    const lastNl = buf.lastIndexOf(0x0a);
    if (lastNl < 0) return { lines: [], offset };
    const chunk = buf.subarray(0, lastNl + 1);
    const text = chunk.toString("utf8");
    const lines = text.split(/\n/).filter((l) => l.length > 0);
    const newOffset = offset + lastNl + 1;
    return { lines, offset: newOffset };
  } finally {
    await fd.close();
  }
}

/**
 * @param {string[]} lines
 * @param {Map<string, string>} convoModel
 * @param {{ allowNonSuccess?: boolean, providerLabel?: string, cursorConfigDir?: string }} opts
 */
export async function processLogLines(lines, convoModel, opts, knownRids) {
  /** @type {Record<string, unknown>[]} */
  const records = [];
  let skipped = 0;

  for (const line of lines) {
    const parsed = parseStructuredLogLine(line);
    if (!parsed) continue;
    const { ts, obj } = parsed;

    const createEvt = parseAnalyticsCreate(obj);
    if (createEvt) convoModel.set(createEvt.conversationId, createEvt.model);

    const outcome = parseTurnOutcome(obj, { allowNonSuccess: opts.allowNonSuccess });
    if (!outcome) continue;

    const rid = ridForTurn(outcome.request_id);
    if (knownRids.has(rid)) {
      skipped += 1;
      continue;
    }

    let model = "unknown";
    const session = outcome.conversation_id;
    if (session && convoModel.has(session)) {
      model = convoModel.get(session);
    } else if (session) {
      const fromStore = await resolveModelFromStore(session, { cursorConfigDir: opts.cursorConfigDir });
      if (fromStore) model = fromStore;
    }

    const record = {
      rid,
      t: isoOrNow(ts),
      in: outcome.input_tokens,
      out: outcome.output_tokens,
      cache_read: outcome.cache_read_tokens,
      cache_write: outcome.cache_write_tokens,
      ms: outcome.duration_ms ?? undefined,
      ttft_ms: outcome.ttft_ms ?? undefined,
      session: session || undefined,
      surface: outcome.surface || undefined,
      source: "cursor-log",
      agent: "cursor",
      provider: String(opts.providerLabel || "orca-official").trim() || "orca-official",
      status: 200,
      model,
      outcome: outcome.outcome,
    };
    records.push(record);
    knownRids.add(rid);
  }
  return { records, skipped };
}

function isoOrNow(ts) {
  if (ts) {
    const d = Date.parse(ts);
    if (Number.isFinite(d)) return new Date(d).toISOString();
  }
  return new Date().toISOString();
}

/**
 * @param {{ ledgerPath: string, providerLabel?: string, cursorLogDirs?: string[], allowNonSuccess?: boolean, cursorConfigDir?: string }} cfg
 */
export async function scanCursorLogs(cfg) {
  if (scanning) return lastScanResult || emptyResult();
  scanning = true;
  const errors = [];
  let scannedFiles = 0;
  let newRecords = 0;
  let skipped = 0;
  const ledgerPath = cfg.ledgerPath;

  try {
    const dirs = await discoverLogDirs(cfg);
    let state = await loadCursorLogState(ledgerPath);
    const knownRids = await loadKnownRids(ledgerPath);

    /** @type {string[]} */
    const logFiles = [];
    for (const dir of dirs) {
      try {
        const ents = await fs.readdir(dir, { withFileTypes: true });
        for (const ent of ents) {
          if (ent.isFile() && ent.name.startsWith("session-") && ent.name.endsWith(".log")) {
            logFiles.push(path.join(dir, ent.name));
          }
        }
      } catch (e) {
        errors.push(`list ${dir}: ${String(e?.message || e)}`);
      }
    }

    for (const filePath of logFiles.sort()) {
      scannedFiles += 1;
      let offset = state.files[filePath] ?? 0;
      const convoModel = new Map();
      try {
        const { lines, offset: newOff, error } = await readIncrementalLines(filePath, offset);
        if (error) {
          errors.push(error);
          continue;
        }
        const { records, skipped: sk } = await processLogLines(lines, convoModel, cfg, knownRids);
        skipped += sk;
        for (const rec of records) {
          await appendLedgerLine(rec, ledgerPath);
          newRecords += 1;
        }
        state.files[filePath] = newOff;
      } catch (e) {
        errors.push(`${path.basename(filePath)}: ${String(e?.message || e)}`);
      }
    }

    try {
      await saveCursorLogState(ledgerPath, state.files);
    } catch (e) {
      errors.push(`state save: ${String(e?.message || e)}`);
    }
  } catch (e) {
    errors.push(String(e?.message || e));
  }

  lastScanResult = {
    at: new Date().toISOString(),
    scannedFiles,
    newRecords,
    skipped,
    errors,
  };
  scanning = false;
  return lastScanResult;
}

function emptyResult() {
  return { at: new Date().toISOString(), scannedFiles: 0, newRecords: 0, skipped: 0, errors: [] };
}