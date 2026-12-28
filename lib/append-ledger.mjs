import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { defaultLedgerPath, resolveLedgerPath } from "./paths.mjs";

/**
 * @param {Record<string, unknown>} line
 * @param {string} [ledgerPath]
 */
export async function appendLedgerLine(line, ledgerPath = resolveLedgerPath("")) {
  const file = ledgerPath || defaultLedgerPath();
  await mkdir(path.dirname(file), { recursive: true });
  const json = JSON.stringify(line);
  await appendFile(file, `${json}\n`, "utf8");
  return file;
}