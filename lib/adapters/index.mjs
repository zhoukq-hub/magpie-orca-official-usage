import { adaptCursorAfterAgentResponse } from "./cursor.mjs";

const ADAPTERS = [
  {
    id: "cursor-afterAgentResponse",
    adapt: adaptCursorAfterAgentResponse,
  },
];

/**
 * @param {Record<string, unknown>} payload Raw hook JSON (stdin).
 * @param {{ hookEvent?: string }} [ctx]
 * @returns {{ adapterId: string, ledger: Record<string, unknown> } | null}
 */
export function adaptHookPayload(payload, ctx = {}) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  for (const { id, adapt } of ADAPTERS) {
    const ledger = adapt(payload, ctx);
    if (ledger) return { adapterId: id, ledger };
  }
  return null;
}

export { adaptCursorAfterAgentResponse } from "./cursor.mjs";