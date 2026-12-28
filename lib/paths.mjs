import path from "node:path";
import os from "node:os";

export function defaultLedgerPath() {
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  return path.join(base, "orca", "magpie-official-usage.jsonl");
}

export function statePathFor(ledgerPath) {
  return `${ledgerPath}.magpie-sync-state.json`;
}

export function resolveLedgerPath(configured) {
  const text = String(configured || process.env.ORCA_MAGPIE_LEDGER || "").trim();
  return text || defaultLedgerPath();
}