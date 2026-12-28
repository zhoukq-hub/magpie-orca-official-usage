# Cursor (Orca-managed) ledger reporter

## Verified payload (afterAgentResponse)

Cursor’s agent CLI passes JSON on **stdin** for each hook invocation. For **`afterAgentResponse`**, Orca’s bundled Cursor runtime (`after-agent-hooks.ts`, agent runtime `2026.12.02` on this machine) supplies:

| Field | Type | Used for ledger |
|-------|------|-----------------|
| `conversation_id` | string | `session` |
| `generation_id` | string | `rid` suffix |
| `model` | string | `model` |
| `input_tokens` | number (optional) | `in` |
| `output_tokens` | number (optional) | `out` |
| `cache_read_tokens` | number (optional) | `cache_read` |
| `cache_write_tokens` | number (optional) | `cache_write` |
| `text` | string | **discarded** (never written) |

Other hook events (`preToolUse`, `stop`, …) reuse `C:\Users\13337\.orca\agent-hooks\cursor-hook.cmd` with different shapes; this reporter **only** records lines when `generation_id`, `model`, and at least one token field are present.

## What you must change (not automatic)

Orca installs **`C:\Users\13337\.cursor\hooks.json`** pointing at `cursor-hook.cmd`. Nothing writes the Magpie ledger until you add one of the options below. Orca may refresh that file on updates; re-merge if needed.

### Option A — Second hook on afterAgentResponse only (recommended)

Add a **second** entry under `hooks.afterAgentResponse` (keep the existing Orca `cursor-hook.cmd`):

```json
"afterAgentResponse": [
  {
    "command": "C:/Users/13337/.orca/agent-hooks/cursor-hook.cmd",
    "timeout": 10
  },
  {
    "command": "node C:/path/to/magpie-orca-official-usage/reporter/hook_to_ledger.mjs",
    "timeout": 5
  }
]
```

`hook_to_ledger.mjs` ignores events it cannot map (exit 0). On Windows, point `command` at your Node install if `node` is not on PATH for Cursor hooks, e.g. `D:/Program Files/nodejs/node.exe` plus the absolute path to `hook_to_ledger.mjs` under the Magpie plugin cache.

### Option B — Chain wrapper (single command slot)

Replace the `afterAgentResponse` command with:

```text
node C:/path/to/magpie-orca-official-usage/reporter/chain_cursor_hook.mjs C:/Users/13337/.orca/agent-hooks/cursor-hook.cmd
```

Optional: `set CURSOR_HOOK_EVENT=afterAgentResponse` in a wrapper `.cmd` if you use the chain on multiple events.

### Option C — Codex / Claude / other Orca hooks

`codex-hook.cmd` forwards stdin to Orca’s HTTP hook; token JSON on stdin for `Stop` / turn-end was **not verified** in this pass. Do not enable other runtimes until you capture a sample payload and add an adapter.

## After hook wiring

1. Install the Magpie page plugin (see README).
2. Confirm ledger grows at `%LOCALAPPDATA%\orca\magpie-official-usage.jsonl`.
3. Open **Orca Official Usage** in Magpie; sync posts to `POST /v1/magpie/usage/requests`.