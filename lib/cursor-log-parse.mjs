const OUTCOME_MSG = "agent_cli.turn.outcome";
const CREATE_EVENT = "cli.request.create";

/**
 * @param {string} line
 */
export function parseStructuredLogLine(line) {
  const m = line.match(/^\[([^\]]+)\]\s+/);
  if (!m) return null;
  const brace = line.indexOf("{", m[0].length);
  if (brace < 0) return null;
  let obj;
  try {
    obj = JSON.parse(line.slice(brace));
  } catch {
    return null;
  }
  return { ts: m[1], obj };
}

/**
 * @param {Record<string, unknown>} obj
 */
export function parseAnalyticsCreate(obj) {
  const name = obj?.eventName || obj?.props?.eventName;
  if (name !== CREATE_EVENT) return null;
  const props = obj.props && typeof obj.props === "object" ? obj.props : obj;
  const conversationId = String(props.conversationId || props.conversation_id || "").trim();
  const model = String(props.model || "").trim();
  if (!conversationId || !model) return null;
  return { conversationId, model };
}

/**
 * @param {Record<string, unknown>} obj
 * @param {{ allowNonSuccess?: boolean }} [opts]
 */
export function parseTurnOutcome(obj, opts = {}) {
  if (obj?.message !== OUTCOME_MSG) return null;
  const meta = obj.metadata && typeof obj.metadata === "object" ? obj.metadata : {};
  const outcome = String(meta.outcome || "").toLowerCase();
  if (outcome !== "success" && !opts.allowNonSuccess) return null;
  if (outcome !== "success" && opts.allowNonSuccess && outcome !== "error" && outcome !== "aborted") {
    return null;
  }

  const requestId = String(meta.request_id || "").trim();
  if (!requestId) return null;

  const inTok = numStr(meta.input_tokens);
  const outTok = numStr(meta.output_tokens);
  if (inTok == null && outTok == null) return null;

  return {
    request_id: requestId,
    conversation_id: String(meta.conversation_id || "").trim() || undefined,
    surface: String(meta.surface || "").trim() || undefined,
    outcome,
    input_tokens: inTok ?? 0,
    output_tokens: outTok ?? 0,
    cache_read_tokens: numStr(meta.cache_read_tokens) ?? 0,
    cache_write_tokens: numStr(meta.cache_write_tokens) ?? 0,
    duration_ms: numStr(meta.duration_ms),
    ttft_ms: numStr(meta.ttft_ms),
  };
}

function numStr(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

export function modelNameFromStoreBytes(buf) {
  const text = Buffer.isBuffer(buf) ? buf.toString("latin1") : String(buf);
  const m = text.match(/"modelName"\s*:\s*"([^"]+)"/);
  return m ? m[1] : null;
}

export function ridForTurn(requestId) {
  return `cursor-turn-${requestId}`;
}