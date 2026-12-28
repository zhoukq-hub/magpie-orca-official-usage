#!/usr/bin/env node
/**
 * Read one Cursor/agent hook JSON object from stdin; append ledger line when supported.
 * Never writes prompt/response text fields. Exit 0 when skipped (fail-open for hooks).
 */
import { adaptHookPayload } from "../lib/adapters/index.mjs";
import { appendLedgerLine } from "../lib/append-ledger.mjs";
import { resolveLedgerPath } from "../lib/paths.mjs";

async function main() {
  const raw = await readStdin();
  if (!raw.trim()) return;
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    process.exitCode = 2;
    return;
  }
  const hookEvent = String(
    process.env.CURSOR_HOOK_EVENT ||
      process.env.HOOK_EVENT ||
      payload.hook_event_name ||
      payload.hookEvent ||
      "",
  ).trim();
  const adapted = adaptHookPayload(payload, { hookEvent: hookEvent || undefined });
  if (!adapted) return;
  const ledgerPath = resolveLedgerPath(process.env.ORCA_MAGPIE_LEDGER);
  await appendLedgerLine(adapted.ledger, ledgerPath);
}

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => chunks.push(c));
    process.stdin.on("end", () => resolve(chunks.join("")));
    process.stdin.on("error", reject);
  });
}

main().catch(() => {
  process.exitCode = 1;
});