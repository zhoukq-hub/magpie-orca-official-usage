import { adaptCursorAfterAgentResponse, adaptCursorStop } from "./cursor.mjs";

const ADAPTERS = [
  {
    id: "cursor-stop",
    adapt: adaptCursorStop,
  },
  {
    id: "cursor-afterAgentResponse",
    adapt: adaptCursorAfterAgentResponse,
  },
];

/**
 * @param {Record<string, unknown>} payload Raw hook JSON (stdin).
 * @param {{ hookEvent?: string }} [ctx]
 */
export function adaptHookPayload(payload, ctx = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  for (const { id, adapt } of ADAPTERS) {
    const ledger = adapt(payload, ctx);
    if (ledger) return { adapterId: id, ledger };
  }
  return null;
}

export { adaptCursorAfterAgentResponse, adaptCursorStop } from "./cursor.mjs";