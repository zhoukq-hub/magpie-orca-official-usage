/**
 * Cursor CLI hook inputs (Orca agent runtime 2026.12.02).
 * - stop: primary path for agent completion (4475.index.js / stop hook).
 * - afterAgentResponse: legacy/alternate; may not fire on all runs.
 */

/**
 * @param {Record<string, unknown>} payload
 * @param {{ hookEvent?: string }} [ctx]
 */
export function adaptCursorStop(payload, ctx = {}) {
  const event = resolveHookEvent(payload, ctx);
  if (event && event !== "stop") return null;
  if (!event && !hasStopShape(payload)) return null;

  const status = str(payload.status).toLowerCase();
  if (status && status !== "completed") return null;
  if (!status && event === "stop") return null;

  return buildLedgerLine(payload, "cursor-stop");
}

/**
 * @param {Record<string, unknown>} payload
 * @param {{ hookEvent?: string }} [ctx]
 */
export function adaptCursorAfterAgentResponse(payload, ctx = {}) {
  const event = resolveHookEvent(payload, ctx);
  if (event && event !== "afterAgentResponse") return null;
  if (!event && hasStopShape(payload)) return null;
  if (payload.tool_name || payload.tool_input || payload.command) return null;

  const line = buildLedgerLine(payload, "cursor-afterAgentResponse");
  return line;
}

function resolveHookEvent(payload, ctx) {
  const fromEnv = str(ctx.hookEvent);
  if (fromEnv) return fromEnv;
  const fromPayload = str(payload.hook_event_name || payload.hookEvent);
  return fromPayload;
}

function hasStopShape(payload) {
  const status = str(payload.status);
  return Boolean(status && str(payload.generation_id));
}

function buildLedgerLine(payload, source) {
  const generationId = str(payload.generation_id);
  const model = str(payload.model);
  if (!generationId || !model) return null;

  const inTok = num(payload.input_tokens);
  const outTok = num(payload.output_tokens);
  const cacheRead = num(payload.cache_read_tokens);
  const cacheWrite = num(payload.cache_write_tokens);
  const hasUsage =
    inTok != null || outTok != null || cacheRead != null || cacheWrite != null;
  if (!hasUsage) return null;

  return {
    rid: `orca-cursor-${generationId}`,
    t: new Date().toISOString(),
    agent: "cursor",
    model,
    in: inTok ?? 0,
    out: outTok ?? 0,
    cache_read: cacheRead ?? 0,
    cache_write: cacheWrite ?? 0,
    session: str(payload.conversation_id) || undefined,
    source,
    status: 200,
  };
}

function str(value) {
  const text = String(value ?? "").trim();
  return text || "";
}

function num(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}