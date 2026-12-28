import { createReadStream } from "node:fs";
import { open, readFile, rename, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import path from "node:path";
import { statePathFor } from "./paths.mjs";

/**
 * @typedef {{
 *   rid: string,
 *   t: string | number,
 *   agent?: string,
 *   provider?: string,
 *   model?: string,
 *   in?: number,
 *   out?: number,
 *   cache_read?: number,
 *   cache_write?: number,
 *   reasoning?: number,
 *   [key: string]: unknown
 * }} LedgerLine
 */

/** @typedef {{ offset: number, ledgerSize: number, parsed: number, errors: string[] }} ReadBatch */

export async function loadSyncState(ledgerPath) {
  const statePath = statePathFor(ledgerPath);
  try {
    const raw = await readFile(statePath, "utf8");
    const data = JSON.parse(raw);
    const offset = Number(data?.offset);
    return {
      offset: Number.isFinite(offset) && offset >= 0 ? offset : 0,
    };
  } catch {
    return { offset: 0 };
  }
}

export async function saveSyncState(ledgerPath, offset) {
  const statePath = statePathFor(ledgerPath);
  const tmp = `${statePath}.${process.pid}.tmp`;
  await writeFile(
    tmp,
    JSON.stringify({ version: 1, offset, updatedAt: new Date().toISOString() }, null, 0),
    "utf8",
  );
  await rename(tmp, statePath);
}

/**
 * Read ledger bytes after `offset`, return parsed lines and new offset.
 * @param {string} ledgerPath
 * @param {number} offset
 * @returns {Promise<ReadBatch & { lines: LedgerLine[] }>}
 */
export async function readLedgerFromOffset(ledgerPath, offset) {
  /** @type {LedgerLine[]} */
  const lines = [];
  const errors = [];
  let parsed = 0;
  let ledgerSize = 0;
  try {
    const fh = await open(ledgerPath, "r");
    try {
      const st = await fh.stat();
      ledgerSize = st.size;
      if (offset > ledgerSize) offset = 0;
      if (ledgerSize <= offset) {
        return { offset, ledgerSize, parsed, errors, lines };
      }
      const stream = createReadStream(ledgerPath, { start: offset, encoding: "utf8" });
      const rl = createInterface({ input: stream, crlfDelay: Infinity });
      let buffer = "";
      for await (const chunk of rl) {
        const line = chunk.trim();
        if (!line) continue;
        try {
          const obj = JSON.parse(line);
          if (obj && typeof obj === "object") {
            lines.push(obj);
            parsed += 1;
          }
        } catch (e) {
          errors.push(`parse: ${String(e?.message || e).slice(0, 80)}`);
        }
      }
      offset = ledgerSize;
    } finally {
      await fh.close();
    }
  } catch (e) {
    if (e && typeof e === "object" && "code" in e && e.code === "ENOENT") {
      return { offset: 0, ledgerSize: 0, parsed: 0, errors, lines };
    }
    errors.push(`read: ${String(e?.message || e)}`);
  }
  return { offset, ledgerSize, parsed, errors, lines };
}

export function ledgerDir(ledgerPath) {
  return path.dirname(ledgerPath);
}