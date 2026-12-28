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
      const res = await fetch(`${url}/v1/magpie/usage?period=today`, {
        headers: gatewayHeaders(),
        signal: AbortSignal.timeout(2500),
      });
      if (res.ok) {
        await res.body?.cancel().catch(() => {});
        picked = { at: Date.now(), url };
        return url;
      }
      await res.body?.cancel().catch(() => {});
    } catch {
      // next
    }
  }
  return gatewayCandidates(options)[0] || DEFAULT_GATEWAY;
}

export async function postUsageRequests(gateway, records) {
  const url = `${gateway.replace(/\/+$/, "")}/v1/magpie/usage/requests`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      ...gatewayHeaders(),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(records),
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = { raw: text.slice(0, 500) };
  }
  if (!res.ok) {
    const msg = body?.error || body?.message || res.statusText || `HTTP ${res.status}`;
    throw new Error(String(msg));
  }
  return body;
}

export async function fetchUsageSummary(gateway, period = "today", provider) {
  const base = gateway.replace(/\/+$/, "");
  const q = new URLSearchParams({ period });
  const url = `${base}/v1/magpie/usage/requests?${q}`;
  const res = await fetch(url, {
    headers: gatewayHeaders(),
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const filtered = provider
    ? rows.filter((r) => String(r?.provider || "") === provider)
    : rows;
  return { ...data, rows: filtered };
}