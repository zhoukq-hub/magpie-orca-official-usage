/** @typedef {import('./ledger.mjs').LedgerLine} LedgerLine */

const PROVIDER_DEFAULT = "orca-official";

/**
 * Map one ledger JSON object to Magpie usage.jsonl ingest shape.
 * @see https://github.com/yetone/magpie/blob/main/docs/subsystems/gateway-sessions.md
 * @param {LedgerLine} line
 * @param {{ providerLabel?: string }} opts
 */
export function mapLedgerToMagpie(line, opts = {}) {
  const provider = String(opts.providerLabel || line.provider || PROVIDER_DEFAULT).trim() || PROVIDER_DEFAULT;
  const agent = String(line.agent || "orca").trim() || "orca";
  const model = String(line.model || "unknown").trim() || "unknown";
  const rid = String(line.rid || "").trim();
  if (!rid) throw new Error("ledger line missing rid");
  const t = normalizeTime(line.t);
  if (!t) throw new Error("ledger line missing t");

  const status = normalizeStatus(line.status);

  const out = {
    t,
    agent,
    provider,
    model,
    rid,
    status,
  };
  assignInt(out, "in", line.in ?? line.input_tokens ?? line.inputTokens);
  assignInt(out, "out", line.out ?? line.output_tokens ?? line.outputTokens);
  assignInt(out, "cache_read", line.cache_read ?? line.cached_input_tokens ?? line.cachedInputTokens);
  assignInt(out, "cache_write", line.cache_write ?? line.cache_write_tokens ?? line.cacheWriteTokens);
  assignInt(out, "reasoning", line.reasoning ?? line.reasoning_tokens ?? line.reasoningTokens);
  if (line.ms != null) assignInt(out, "ms", line.ms);
  if (line.ttft_ms != null) assignInt(out, "ttft_ms", line.ttft_ms);
  if (line.session) out.session = String(line.session);
  if (line.req) out.req = String(line.req);
  if (line.served) out.served = String(line.served);
  return out;
}

function assignInt(target, key, value) {
  if (value == null || value === "") return;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return;
  target[key] = Math.floor(n);
}

function normalizeStatus(value) {
  if (value == null || value === "") return 200;
  const n = Number(value);
  if (!Number.isFinite(n)) return 200;
  const code = Math.floor(n);
  if (code >= 100 && code <= 599) return code;
  return 200;
}

function normalizeTime(value) {
  if (value == null || value === "") return "";
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    return new Date(ms).toISOString();
  }
  const text = String(value).trim();
  const d = Date.parse(text);
  if (Number.isFinite(d)) return new Date(d).toISOString();
  return "";
}