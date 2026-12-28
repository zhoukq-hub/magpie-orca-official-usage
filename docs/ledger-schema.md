# Ledger schema

Local append-only JSONL (default `%LOCALAPPDATA%\orca\magpie-official-usage.jsonl` on Windows, `$LOCALAPPDATA/orca/...`).

Each line is one **request** with real token counts. Do **not** store prompts, completions, API keys, or hook secrets.

## Required

| Field | Type | Description |
|-------|------|-------------|
| `rid` | string | Unique id for Magpie ingest (e.g. `orca-cursor-<turn-id>`). |
| `t` | ISO 8601 or unix seconds/ms | Request time. |
| `model` | string | Model id served (e.g. `composer-2.5`). |

## Recommended

| Field | Type | Maps to Magpie |
|-------|------|----------------|
| `agent` | string | `cursor`, `codex`, `muse`, … |
| `in` | int | `in` |
| `out` | int | `out` |
| `cache_read` | int | `cache_read` |
| `cache_write` | int | `cache_write` |
| `reasoning` | int | `reasoning` |
| `source` | string | Label only (e.g. `orca-hook`); not sent as conversation text |

Snake_case aliases `input_tokens`, `output_tokens`, `cached_input_tokens` are accepted.

## Magpie ingest

The plugin maps each line to `POST /v1/magpie/usage/requests` with `provider: orca-official` (configurable). See [Magpie gateway sessions](https://github.com/yetone/magpie/blob/main/docs/subsystems/gateway-sessions.md).

## Populating the ledger

1. **Cursor (verified):** `node reporter/hook_to_ledger.mjs` on `afterAgentResponse` — see [cursor-hook-setup.md](cursor-hook-setup.md).
2. **`reporter/append_ledger.py`** — manual or custom integrations (generic JSON).
3. Manual append for testing (example line):

```json
{"rid":"orca-cursor-demo-1","t":"2026-12-28T04:00:00Z","agent":"cursor","model":"composer-2.5","in":1200,"out":400,"cache_read":8000,"source":"manual-test"}
```