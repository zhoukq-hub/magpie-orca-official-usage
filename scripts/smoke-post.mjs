#!/usr/bin/env node
/**
 * POST one smoke record to local Magpie. Prints rid for cleanup.
 * Usage: node scripts/smoke-post.mjs [gatewayUrl]
 */
import { postUsageRequests, resolveGateway } from "../lib/gateway.mjs";
import { mapLedgerToMagpie } from "../lib/map-record.mjs";

const rid = `smoke-v021-${Date.now()}`;
const gateway = process.argv[2] || (await resolveGateway({}));
const record = mapLedgerToMagpie({
  rid,
  t: new Date().toISOString(),
  agent: "cursor",
  model: "smoke-test",
  in: 1,
  out: 1,
  cache_read: 0,
  source: "smoke-post.mjs",
});

const body = await postUsageRequests(gateway, [record]);
console.log(JSON.stringify({ rid, gateway, accepted: body?.accepted ?? body }, null, 2));