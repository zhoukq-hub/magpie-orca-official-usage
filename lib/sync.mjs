import { mapLedgerToMagpie } from "./map-record.mjs";
import { loadSyncState, readLedgerFromOffset, saveSyncState } from "./ledger.mjs";
import { postUsageRequests, resolveGateway } from "./gateway.mjs";

const BATCH = 500;

/** @typedef {{
 *   at: string,
 *   ok: boolean,
 *   ingested: number,
 *   skipped: number,
 *   ledgerPath: string,
 *   gateway: string,
 *   errors: string[],
 * }} SyncResult */

let lastResult = /** @type {SyncResult | null} */ (null);
let syncing = false;

export function getLastSyncResult() {
  return lastResult;
}

/**
 * @param {{ ledgerPath: string, gateway?: string, providerLabel?: string }} cfg
 */
export async function runSync(cfg) {
  if (syncing) return lastResult;
  syncing = true;
  const errors = [];
  let ingested = 0;
  let skipped = 0;
  const gateway = await resolveGateway({ gateway: cfg.gateway });
  const state = await loadSyncState(cfg.ledgerPath);
  const batch = await readLedgerFromOffset(cfg.ledgerPath, state.offset);
  errors.push(...batch.errors);

  const records = [];
  for (const line of batch.lines) {
    try {
      records.push(mapLedgerToMagpie(line, { providerLabel: cfg.providerLabel }));
    } catch (e) {
      skipped += 1;
      errors.push(`map ${line?.rid || "?"}: ${String(e?.message || e)}`);
    }
  }

  for (let i = 0; i < records.length; i += BATCH) {
    const slice = records.slice(i, i + BATCH);
    if (!slice.length) continue;
    try {
      await postUsageRequests(gateway, slice);
      ingested += slice.length;
    } catch (e) {
      errors.push(`post: ${String(e?.message || e)}`);
      break;
    }
  }

  const postedAll = records.length === 0 || ingested === records.length;
  if (postedAll) {
    try {
      await saveSyncState(cfg.ledgerPath, batch.offset);
    } catch (e) {
      errors.push(`state: ${String(e?.message || e)}`);
    }
  } else if (records.length > 0) {
    errors.push("offset not advanced: partial ingest failure (safe to retry)");
  }

  lastResult = {
    at: new Date().toISOString(),
    ok: errors.length === 0 || ingested > 0,
    ingested,
    skipped,
    ledgerPath: cfg.ledgerPath,
    gateway,
    errors,
  };
  syncing = false;
  return lastResult;
}