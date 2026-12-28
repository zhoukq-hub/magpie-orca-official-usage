import { scanCursorLogs, getLastScanResult } from "./cursor-log-scanner.mjs";
import { runSync, getLastSyncResult } from "./sync.mjs";

/**
 * @param {{ ledgerPath: string, gateway?: string, providerLabel?: string, cursorLogDirs?: string[] }} cfg
 */
export async function collectAndSync(cfg) {
  let scan = null;
  try {
    scan = await scanCursorLogs(cfg);
  } catch (e) {
    scan = {
      at: new Date().toISOString(),
      scannedFiles: 0,
      newRecords: 0,
      skipped: 0,
      errors: [String(e?.message || e)],
    };
  }
  const sync = await runSync(cfg);
  return { scan: scan || getLastScanResult(), sync: sync || getLastSyncResult() };
}

export { getLastScanResult };