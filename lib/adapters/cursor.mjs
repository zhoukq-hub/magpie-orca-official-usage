/**
 * Cursor CLI afterAgentResponse hook input.
 * Verified against Orca-bundled Cursor agent runtime 2026.12.02
 * (agent-runtimes/cursor/.../after-agent-hooks.ts → executeHookForStep).
 *
 * Fields: conversation_id, generation_id, model, text (discarded),
 * input_tokens, output_tokens, cache_read_tokens, cache_write_tokens.
 */

/**
 * @param {Record<string, unknown>} payload
 * @param {{ hookEvent?: string }} [ctx]
 * @returns {Record<string, unknown> | null}
 */
export function adaptCursorAfterAgentResponse(payload, ctx = {}) {
  if (ctx.hookEvent && ctx.hookEvent !== "afterAgentResponse") return null;
  if (payload.tool_name || payload.tool_input || payload.command) return null;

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
    source: "cursor-afterAgentResponse",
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