import { readFile, stat } from "node:fs/promises";
import { loadSyncState } from "./ledger.mjs";

/**
 * @param {string} ledgerPath
 * @returns {Promise<import('./ledger.mjs').LedgerLine[]>}
 */
export async function readAllLedgerLines(ledgerPath) {
  /** @type {import('./ledger.mjs').LedgerLine[]} */
  const lines = [];
  let raw;
  try {
    raw = await readFile(ledgerPath, "utf8");
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "ENOENT") return lines;
    throw e;
  }
  for (const chunk of raw.split(/\r?\n/)) {
    const line = chunk.trim();
    if (!line) continue;
    try {
      const obj = JSON.parse(line);
      if (obj && typeof obj === "object") lines.push(obj);
    } catch {
      /* skip bad line */
    }
  }
  return lines;
}

/**
 * @param {string} ledgerPath
 * @param {{ providerLabel?: string, limit?: number }} opts
 */
export async function ledgerUsageForApi(ledgerPath, opts = {}) {
  const provider = String(opts.providerLabel || "orca-official").trim();
  const limit = Math.min(500, Math.max(1, Number(opts.limit) || 200));
  const all = await readAllLedgerLines(ledgerPath);
  const state = await loadSyncState(ledgerPath);
  let ledgerSize = 0;
  try {
    ledgerSize = (await stat(ledgerPath)).size;
  } catch {
    ledgerSize = 0;
  }
  const pendingBytes = Math.max(0, ledgerSize - state.offset);

  const rows = all
    .filter((l) => {
      const p = String(l.provider || provider).trim();
      return !provider || p === provider || !l.provider;
    })
    .map((l) => ({
      rid: l.rid,
      t: normalizeDisplayTime(l.t),
      agent: l.agent || "orca",
      model: l.model || "unknown",
      in: num(l.in ?? l.input_tokens),
      out: num(l.out ?? l.output_tokens),
      cache_read: num(l.cache_read ?? l.cached_input_tokens),
      cache_write: num(l.cache_write ?? l.cache_write_tokens),
      ttft_ms: num(l.ttft_ms),
      ms: num(l.ms),
      surface: l.surface ? String(l.surface) : null,
      session: l.session ? String(l.session) : null,
      source: l.source,
    }))
    .reverse()
    .slice(0, limit);

  const out = {
    source: "ledger",
    provider,
    rows,
    ledgerLineCount: all.length,
    pendingBytes,
    syncOffset: state.offset,
    ledgerSize,
  };
  if (opts.lastScan) out.lastScan = opts.lastScan;
  return out;
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : null;
}

function normalizeDisplayTime(value) {
  if (value == null) return "";
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  return String(value);
}