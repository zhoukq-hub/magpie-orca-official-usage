# Ledger schema

Local append-only JSONL (default `%LOCALAPPDATA%\orca\magpie-official-usage.jsonl` on Windows).

Each line is one **request** with **real** token counts. Do **not** store prompts, completions, API keys, or hook secrets.

## Required

| Field | Type | Description |
|-------|------|-------------|
| `rid` | string | Unique id for Magpie ingest (e.g. `cursor-turn-<request_id>` from CLI logs, or `orca-cursor-<generation_id>` from hooks). |
| `t` | ISO 8601 or unix seconds/ms | Request time. |
| `model` | string | Model id (from log analytics, `store.db` bytes, or hook payload). |

## Recommended

| Field | Type | Maps to Magpie |
|-------|------|----------------|
| `agent` | string | `cursor`, … |
| `in` / `out` | int | `in` / `out` |
| `cache_read` / `cache_write` | int | `cache_read` / `cache_write` |
| `ttft_ms` / `ms` | int | `ttft_ms` / `ms` |
| `surface` | string | UI only (`headless`, `tui`, …) |
| `session` | string | `conversation_id` |
| `source` | string | `cursor-log`, `orca-hook`, … |
| `status` | int | HTTP-style; default **200** for successful turns |

Snake_case aliases `input_tokens`, `output_tokens`, `cached_input_tokens` are accepted by the mapper.

## Populating the ledger

1. **Automatic (default):** plugin scans `%TEMP%\cursor-agent-logs-*\session-*.log` — state file `${ledgerPath}.cursor-log-state.json`. Override dirs with `CURSOR_AGENT_LOG_DIRS`.
2. **Cursor hooks (optional):** `reporter/hook_to_ledger.mjs` when `stop` / `afterAgentResponse` fire — [cursor-hook-setup.md](cursor-hook-setup.md).
3. **Manual:** `reporter/append_ledger.py` or pipe JSON into `hook_to_ledger.mjs`.

Example test line:

```json
{"rid":"cursor-turn-demo-1","t":"2026-12-28T04:00:00Z","agent":"cursor","model":"composer-2.5","in":1200,"out":400,"cache_read":8000,"cache_write":0,"source":"manual-test","status":200}
```

## Magpie ingest

Mapped to `POST /v1/magpie/usage/requests` with `provider: orca-official` (configurable).