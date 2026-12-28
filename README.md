# magpie-orca-official-usage

Magpie **page plugin** that ingests **Orca official-subscription** request token counts into your local Magpie via the supported ingest API [`POST /v1/magpie/usage/requests`](https://usemagpie.ai/docs/integrate) (provider label **`orca-official`**). Data flows from a **local JSONL ledger** you populate from Orca agent hooks (or any tool)—not from network interception.

## Privacy

- The plugin and reporter only handle **token metadata** (counts, model, agent, timestamps, request ids).
- **No** prompts, completions, secrets, or hook tokens are read from the ledger or uploaded.
- Sync talks to **localhost Magpie** only (`127.0.0.1:3425` by default).

## Requirements

- Magpie **≥ 0.1.1220** (ingest route)
- Node **≥ 22** (plugin host)
- Python **3.8+** (optional, for `reporter/append_ledger.py`)

## Install (Magpie)

```text
magpie plugin add github:zhoukq-hub/magpie-orca-official-usage
magpie plugin on @zhoukq-hub/magpie-orca-official-usage
```

Open **Orca Official Usage** in the Magpie plugins sidebar.

### Options

| Option | Default | Meaning |
|--------|---------|---------|
| `port` | `3468` | Local page service port |
| `ledgerPath` | `%LOCALAPPDATA%/orca/magpie-official-usage.jsonl` | JSONL ledger |
| `gateway` | auto | Magpie gateway URL |
| `syncIntervalSec` | `30` | Background sync interval |
| `providerLabel` | `orca-official` | Magpie `provider` field |

Environment overrides: `ORCA_MAGPIE_LEDGER`, `ORCA_MAGPIE_GATEWAY`, `MAGPIE_GATEWAY_KEY` / `MAGPIE_API_KEY` (Bearer for non-loopback ingest).

## Ledger + hook pipeline

1. After an Orca-managed agent turn, your hook sidecar extracts **token fields** from Orca’s hook payload (implementation-specific) and appends one JSON line.
2. Use `reporter/append_ledger.py` (stdin JSON) — see [docs/ledger-schema.md](docs/ledger-schema.md).
3. The plugin service tails the ledger and POSTs new lines to Magpie; rows appear in this page and in Magpie **Usage** as **reported** traffic.

Example test line:

```bash
echo '{"rid":"orca-cursor-test-1","t":"2026-12-28T04:00:00Z","agent":"cursor","model":"composer-2.5","in":100,"out":50,"cache_read":200,"source":"manual"}' | python reporter/append_ledger.py
```

## Limitations

| Topic | Detail |
|-------|--------|
| Hook JSON | Orca does not ship a stable public hook payload schema in this repository; you must map your hook/version to ledger fields. |
| Official vs gateway | Traffic already routed through **Magpie** is counted by Magpie natively; this plugin is for **Orca official / direct-vendor** calls Magpie did not see. |
| Cursor / Composer | Same ledger format; agent label `cursor` is recommended. |
| Quotas | Ingested reported rows do not consume gateway key limits (Magpie #1874), but they are not Orca billing UI—they mirror what you write to the ledger. |
| Double counting | Do not report requests that already went through Magpie gateway (check routing logs). |

## Development

```bash
npm test
node lib/server.mjs  # optional manual run via startServer import
```

## License

MIT