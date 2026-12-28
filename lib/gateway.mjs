import { postJsonWithCurlFallback, requestJson } from "./transport.mjs";

const DEFAULT_GATEWAY = "http://127.0.0.1:3425";

function normalizeGateway(value) {
  const text = String(value || "").trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(text) ? text : "";
}

export function gatewayCandidates(options = {}) {
  const out = [];
  const push = (value) => {
    const text = normalizeGateway(value);
    if (text && !out.includes(text)) out.push(text);
  };
  push(options.gateway);
  push(process.env.ORCA_MAGPIE_GATEWAY);
  push(process.env.MAGPIE_GATEWAY);
  const addr = process.env.MAGPIE_ADDR;
  if (addr) {
    const loopback = String(addr).replace(/^(0\.0\.0\.0|\[::\]):/, "127.0.0.1:");
    if (/^(\[[0-9a-f:.]+\]|[\w.-]+):\d+$/i.test(loopback)) push(`http://${loopback}`);
  }
  push(DEFAULT_GATEWAY);
  return out;
}

let picked = { at: 0, url: "" };

export function gatewayHeaders() {
  const key = String(
    process.env.MAGPIE_API_KEY || process.env.MAGPIE_GATEWAY_KEY || "",
  ).trim();
  return key ? { Authorization: `Bearer ${key}` } : {};
}

export async function resolveGateway(options = {}) {
  if (options.gateway) {
    const explicit = normalizeGateway(options.gateway);
    if (!explicit) throw new Error("invalid Magpie gateway URL");
    return explicit;
  }
  if (picked.url && Date.now() - picked.at < 60_000) return picked.url;
  for (const url of gatewayCandidates(options)) {
    try {
      const res = await requestJson(`${url}/v1/magpie/usage?period=today`, {
        method: "GET",
        headers: gatewayHeaders(),
        timeoutMs: 2500,
      });
      if (res.status >= 200 && res.status < 300) {
        picked = { at: Date.now(), url };
        return url;
      }
    } catch {
      // next
    }
  }
  return gatewayCandidates(options)[0] || DEFAULT_GATEWAY;
}

export async function postUsageRequests(gateway, records) {
  const url = `${gateway.replace(/\/+$/, "")}/v1/magpie/usage/requests`;
  return postJsonWithCurlFallback(url, {
    headers: gatewayHeaders(),
    body: records,
    timeoutMs: 15_000,
  });
}