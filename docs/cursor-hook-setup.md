# Cursor ledger reporter (optional)

## Prefer the log scanner (v0.3.0+)

For **`cursor-agent -p`** and headless CLI, **real per-request tokens** are written to:

```text
%TEMP%\cursor-agent-logs-<uid>\session-*.log
```

The Magpie plugin scans these logs automatically (`agent_cli.turn.outcome`). No hook is required for CLI usage.

**Verified on Orca 1.4.x / Cursor CLI 2026.12.23:**

| Runtime | `afterAgentResponse` / `stop` | Per-request tokens locally |
|---------|------------------------------|----------------------------|
| **ACP** (`cursor-agent acp`, Orca chat / Orca cursor workers) | **Do not fire** | Not available non-invasively — use plugin **quota** API |
| **Headless `-p`** | `stop` **does not fire**; hooks are unreliable | Use **log scanner** |
| **TUI / CLI with turn.outcome logs** | Optional | **Log scanner** |

`postToolUse` may fire in ACP but carries **no token counts**. Do not use hooks as the primary collector on current builds.

## Hook reporter (legacy fallback)

When **`hooks.stop`** does fire with a completed turn, stdin includes `generation_id`, `model`, token fields, and `status`. The adapter in `lib/adapters/cursor.mjs` records only `status === completed`.

Clone this repo to a **stable path** (not a Magpie plugin cache folder):

```bash
git clone https://github.com/zhoukq-hub/magpie-orca-official-usage <repo>
```

Copy `reporter/cursor-stop-ledger.cmd.example` and point `~/.cursor/hooks.json` **`stop`** at:

```text
node <repo>/reporter/hook_to_ledger.mjs
```

Or chain via `reporter/chain_cursor_hook.mjs` if Orca already owns `stop`.

`hook_to_ledger.mjs` exits **0** when skipping (fail-open).

## After wiring

1. Enable the Magpie page plugin (README).
2. Run a **CLI** turn or complete a **hook-visible** turn; confirm the ledger grows.
3. Open **Orca Official Usage**; **立即同步** runs scan + Magpie ingest.

## Model resolution (log scanner)

Order per turn: `cli.request.create` in the same log file → raw bytes of `store.db` under `CURSOR_CONFIG_DIR` (default `~/.cursor`) matching `"modelName":"..."` → `unknown`.