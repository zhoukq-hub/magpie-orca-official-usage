#!/usr/bin/env python3
"""Append one Orca official-usage ledger line (JSONL). Stdlib only.

Reads one JSON object from stdin or argv file. Never logs prompt/response bodies.
"""
from __future__ import annotations

import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path


def default_ledger() -> Path:
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
    return Path(base) / "orca" / "magpie-official-usage.jsonl"


def normalize_record(data: dict) -> dict:
    rid = str(data.get("rid") or "").strip()
    if not rid:
        rid = f"orca-{uuid.uuid4().hex}"
    t = data.get("t")
    if not t:
        t = datetime.now(timezone.utc).isoformat()
    agent = str(data.get("agent") or "orca").strip() or "orca"
    model = str(data.get("model") or "unknown").strip() or "unknown"
    out = {
        "v": 1,
        "rid": rid,
        "t": t,
        "agent": agent,
        "model": model,
        "source": str(data.get("source") or "orca-hook"),
    }
    for key in (
        "in",
        "out",
        "cache_read",
        "cache_write",
        "reasoning",
        "input_tokens",
        "output_tokens",
        "cached_input_tokens",
        "ms",
        "ttft_ms",
        "status",
        "session",
        "req",
        "served",
        "provider",
    ):
        if key in data and data[key] is not None:
            out[key] = data[key]
    return out


def main() -> int:
    ledger = Path(os.environ.get("ORCA_MAGPIE_LEDGER") or default_ledger())
    ledger.parent.mkdir(parents=True, exist_ok=True)
    raw = sys.stdin.read().strip()
    if not raw and len(sys.argv) > 1:
        raw = Path(sys.argv[1]).read_text(encoding="utf-8").strip()
    if not raw:
        return 0
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        print(f"invalid json: {e}", file=sys.stderr)
        return 2
    if not isinstance(data, dict):
        print("expected json object", file=sys.stderr)
        return 2
    line = normalize_record(data)
    with ledger.open("a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(line, separators=(",", ":"), ensure_ascii=False))
        f.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())