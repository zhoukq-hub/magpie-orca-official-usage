#!/usr/bin/env node
/**
 * Tee hook stdin: append ledger (when supported) then forward bytes to Orca cursor-hook.cmd.
 * Usage: node chain_cursor_hook.mjs <path-to-cursor-hook.cmd>
 * Set CURSOR_HOOK_EVENT=afterAgentResponse when wiring only that event.
 */
import { spawn } from "node:child_process";
import { adaptHookPayload } from "../lib/adapters/index.mjs";
import { appendLedgerLine } from "../lib/append-ledger.mjs";
import { resolveLedgerPath } from "../lib/paths.mjs";

const downstream = process.argv[2];
if (!downstream) {
  console.error("usage: node chain_cursor_hook.mjs <cursor-hook.cmd>");
  process.exit(2);
}

const raw = await readStdinBuffer();
if (raw.length) {
  try {
    const payload = JSON.parse(raw.toString("utf8"));
    const hookEvent = String(process.env.CURSOR_HOOK_EVENT || process.env.HOOK_EVENT || "").trim();
    const adapted = adaptHookPayload(payload, { hookEvent: hookEvent || undefined });
    if (adapted) {
      await appendLedgerLine(adapted.ledger, resolveLedgerPath(process.env.ORCA_MAGPIE_LEDGER));
    }
  } catch {
  }
}

const code = await runDownstream(downstream, raw);
process.exit(code);

function readStdinBuffer() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.on("data", (c) => chunks.push(c));
    process.stdin.on("end", () => resolve(Buffer.concat(chunks)));
    process.stdin.on("error", reject);
  });
}

function runDownstream(command, stdinBuf) {
  return new Promise((resolve) => {
    const child = spawn(command, [], {
      shell: true,
      stdio: ["pipe", "inherit", "inherit"],
      windowsHide: true,
    });
    child.stdin.end(stdinBuf);
    child.on("close", (code) => resolve(code ?? 0));
    child.on("error", () => resolve(1));
  });
}