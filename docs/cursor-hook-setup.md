# Cursor (Orca-managed) ledger reporter

## Which hook fires (verified live)

On Orca Cursor agent runtime **2026.12.02**, a real `cursor-agent -p` run fires the **`stop`** hook at turn end (completion, abort, or error). The runtime passes JSON on **stdin** shaped like:

| Field | Type | Ledger use |
|-------|------|------------|
| `conversation_id` | string | `session` |
| `generation_id` | string | `rid` suffix (`orca-cursor-<id>`, idempotent) |
| `model` | string | `model` |
| `status` | `completed` \| `aborted` \| `error` | only `completed` is recorded |
| `loop_count` | number | ignored |
| `input_tokens` | number | `in` |
| `output_tokens` | number | `out` |
| `cache_read_tokens` | number | `cache_read` |
| `cache_write_tokens` | number | `cache_write` |

`aborted` and `error` stops are **skipped** so partial or failed turns are not counted as successful official-subscription usage. Magpie ingest dedupes on `rid`.

The optional **`afterAgentResponse`** adapter remains for older setups but may not run on current Cursor CLI builds.

## Stable reporter path (avoid Magpie cache)

Magpie plugin caches live under changing `@GH@...@1` folders. For hooks, clone this repo to a **fixed** directory and point `hooks.json` at that copy:

```text
git clone https://github.com/zhoukq-hub/magpie-orca-official-usage C:\Tools\magpie-orca-official-usage
```

Use `reporter\cursor-stop-ledger.cmd.example` as a template (sets `CURSOR_HOOK_EVENT=stop` and calls `hook_to_ledger.mjs`).

## Wire `hooks.stop` in ~/.cursor/hooks.json

Orca manages `C:\Users\13337\.cursor\hooks.json` with `cursor-hook.cmd` on many events. Add a **second** command under **`stop`** only (keep Orca's hook first):

```json
"stop": [
  {
    "command": "C:/Users/13337/.orca/agent-hooks/cursor-hook.cmd",
    "timeout": 10
  },
  {
    "command": "C:/Tools/magpie-orca-official-usage/reporter/cursor-stop-ledger.cmd",
    "timeout": 5
  }
]
```

Or inline (set `CURSOR_HOOK_EVENT=stop` in the environment your shell provides, or rely on payload `status` + tokens when `stop` fires):

```json
{
  "command": "D:/Program Files/nodejs/node.exe C:/Tools/magpie-orca-official-usage/reporter/hook_to_ledger.mjs",
  "timeout": 5
}
```

`hook_to_ledger.mjs` exits **0** when it skips an event (fail-open).

### Chain wrapper (single `stop` slot)

```text
set CURSOR_HOOK_EVENT=stop
node C:/Tools/magpie-orca-official-usage/reporter/chain_cursor_hook.mjs C:/Users/13337/.orca/agent-hooks/cursor-hook.cmd
```

## After hook wiring

1. Install the Magpie page plugin (see README).
2. Run one Cursor agent turn; confirm `%LOCALAPPDATA%\orca\magpie-official-usage.jsonl` gains a line per completed `generation_id`.
3. Open **Orca Official Usage** in Magpie; sync posts to `POST /v1/magpie/usage/requests`.

## Other agents

Codex/Claude Orca hooks still use different stdin shapes; no adapter unless verified on your machine.