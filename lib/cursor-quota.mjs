import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import https from "node:https";

const USAGE_URL = "https://api2.cursor.sh/aiserver.v1.DashboardService/GetCurrentPeriodUsage";
const PLAN_URL = "https://api2.cursor.sh/aiserver.v1.DashboardService/GetPlanInfo";
const CLIENT_VERSION = process.env.CURSOR_CLI_VERSION || "2026.12.23-045d656";

/** @type {{ accessToken: string, expMs: number } | null} */
let tokenCache = null;
/** @type {{ data: Record<string, unknown>, at: number } | null} */
let quotaCache = null;
/** @type {{ planName: string, at: number } | null} */
let planCache = null;

const TOKEN_FALLBACK_TTL_MS = 10 * 60 * 1000;
const QUOTA_TTL_MS = 60 * 1000;

/**
 * @param {{ requestJson?: typeof httpsPostJson, readAuth?: typeof readCursorAccessToken, execPs?: typeof runPowerShellDpapi }} [deps]
 */
export async function fetchQuotaSummary(deps = {}) {
  const requestJson = deps.requestJson || httpsPostJson;
  const readAuth = deps.readAuth || readCursorAccessToken;
  const fetchedAt = new Date().toISOString();

  if (quotaCache && Date.now() - quotaCache.at < QUOTA_TTL_MS) {
    return { ok: true, fetchedAt: new Date(quotaCache.at).toISOString(), ...quotaCache.data };
  }

  let token;
  try {
    token = await readAuth(deps);
  } catch (e) {
    return { ok: false, error: safeError(e), fetchedAt };
  }
  if (!token) {
    return { ok: false, error: "Cursor login token unavailable", fetchedAt };
  }

  const headers = buildHeaders(token);
  try {
    let usageBody = await requestJson(USAGE_URL, {}, headers);
    let planName = "";
    try {
      if (planCache && Date.now() - planCache.at < QUOTA_TTL_MS) {
        planName = planCache.planName;
      } else {
        const planBody = await requestJson(PLAN_URL, {}, headers);
        planName = String(planBody?.planInfo?.planName || "").trim();
        planCache = { planName, at: Date.now() };
      }
    } catch {
      planName = planCache?.planName || "";
    }

    const planUsage = usageBody?.planUsage || usageBody?.plan_usage || {};
    const data = {
      planName,
      totalPercentUsed: numPercent(planUsage.totalPercentUsed ?? planUsage.total_percent_used),
      autoPercentUsed: numPercent(planUsage.autoPercentUsed ?? planUsage.auto_percent_used),
      displayMessage: String(usageBody?.displayMessage || usageBody?.display_message || "").trim(),
      billingCycleEnd: msToIso(planUsage.billingCycleEnd ?? planUsage.billing_cycle_end ?? usageBody?.billingCycleEnd),
    };
    quotaCache = { data, at: Date.now() };
    return { ok: true, fetchedAt, ...data };
  } catch (e) {
    if (e && typeof e === "object" && "status" in e && e.status === 401) {
      tokenCache = null;
      try {
        token = await readAuth({ ...deps, forceRefresh: true });
        if (token) {
          const headers2 = buildHeaders(token);
          const usageBody = await requestJson(USAGE_URL, {}, headers2);
          const planUsage = usageBody?.planUsage || {};
          const data = {
            planName: planCache?.planName || "",
            totalPercentUsed: numPercent(planUsage.totalPercentUsed),
            autoPercentUsed: numPercent(planUsage.autoPercentUsed),
            displayMessage: String(usageBody?.displayMessage || "").trim(),
            billingCycleEnd: msToIso(planUsage.billingCycleEnd),
          };
          quotaCache = { data, at: Date.now() };
          return { ok: true, fetchedAt, ...data };
        }
      } catch {
        // fall through
      }
    }
    return { ok: false, error: safeError(e), fetchedAt };
  }
}

function buildHeaders(token) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return {
    "Content-Type": "application/json",
    "Connect-Protocol-Version": "1",
    Authorization: `Bearer ${token}`,
    "User-Agent": "connect-es/1.6.1",
    "x-cursor-client-version": CLIENT_VERSION,
    "x-cursor-client-type": "cli",
    "x-cursor-timezone": tz,
  };
}

function numPercent(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 10) / 10;
}

function msToIso(v) {
  if (v == null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return new Date(n).toISOString();
}

function safeError(e) {
  const msg = String(e?.message || e || "unknown error");
  if (/DPAPI_UNPROTECT_FAILED|ProtectedData|DPAPI session/i.test(msg)) return "Cursor 登录态解密失败（DPAPI）";
  if (/DPAPI timeout/i.test(msg)) return "读取 Cursor 登录态超时";
  if (/token|bearer|secret/i.test(msg)) return "auth failed";
  if (/auth\.json/i.test(msg)) return "Cannot read Cursor auth.json";
  return `quota fetch failed: ${msg.replace(/[^\x20-\x7E]/g, "?").slice(0, 120)}`;
}

export function cursorAuthPaths() {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return {
      authJson: path.join(appData, "Cursor", "auth.json"),
      authDpapi: path.join(appData, "Cursor", "auth.dpapi"),
    };
  }
  return { authJson: path.join(os.homedir(), ".cursor", "auth.json"), authDpapi: null };
}

/**
 * @param {{ forceRefresh?: boolean, execPs?: typeof runPowerShellDpapi }} [opts]
 */
export async function readCursorAccessToken(opts = {}) {
  if (!opts.forceRefresh && tokenCache && Date.now() < tokenCache.expMs) {
    return tokenCache.accessToken;
  }
  const { authJson, authDpapi } = cursorAuthPaths();
  let parsed;
  try {
    parsed = JSON.parse(await fs.readFile(authJson, "utf8"));
  } catch (e) {
    throw new Error("Cannot read Cursor auth.json");
  }
  if (parsed.accessToken && typeof parsed.accessToken === "string") {
    const exp = jwtExpMs(parsed.accessToken) || Date.now() + TOKEN_FALLBACK_TTL_MS;
    tokenCache = { accessToken: parsed.accessToken, expMs: exp };
    return parsed.accessToken;
  }
  if (process.platform !== "win32" || !authDpapi) {
    throw new Error("Cursor token requires Windows DPAPI or accessToken in auth.json");
  }
  const execPs = opts.execPs || runPowerShellDpapi;
  const sessionJsonB64 = await execPs(authDpapi);
  const sessionJson = Buffer.from(sessionJsonB64, "base64").toString("utf8");
  const session = JSON.parse(sessionJson);
  const accessToken = String(session.accessToken || "").trim();
  if (!accessToken) throw new Error("DPAPI session missing accessToken");
  const exp = jwtExpMs(accessToken) || Date.now() + TOKEN_FALLBACK_TTL_MS;
  tokenCache = { accessToken, expMs: exp - 30_000 };
  return accessToken;
}

function jwtExpMs(token) {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    if (json.exp && Number.isFinite(json.exp)) return json.exp * 1000;
  } catch {
    return null;
  }
  return null;
}

export function dpapiPowerShellScript() {
  return `$ErrorActionPreference = 'Stop'
try {
  Add-Type -AssemblyName System.Security
  $dpapiPath = [Console]::In.ReadLine()
  $raw = Get-Content -LiteralPath $dpapiPath -Raw | ConvertFrom-Json
  $bytes = [Convert]::FromBase64String($raw.dpapi)
  $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
  [Console]::Out.Write([Convert]::ToBase64String($plain))
} catch {
  [Console]::Error.Write('DPAPI_UNPROTECT_FAILED')
  exit 3
}
`;
}

export function runPowerShellDpapi(authDpapiPath) {
  return new Promise((resolve, reject) => {
    const script = dpapiPowerShellScript();
    const child = spawn(
      "powershell.exe",
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
      { stdio: ["pipe", "pipe", "pipe"], windowsHide: true },
    );
    let out = "";
    let err = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("DPAPI timeout"));
    }, 15_000);
    child.stdout.on("data", (c) => {
      out += c;
    });
    child.stderr.on("data", (c) => {
      err += c;
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(err.trim() || `powershell exit ${code}`));
        return;
      }
      resolve(out.trim());
    });
    child.stdin.end(authDpapiPath);
  });
}

export function httpsPostJson(url, body, headers) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body ?? {});
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        port: 443,
        path: u.pathname,
        method: "POST",
        headers: {
          ...headers,
          "Content-Length": String(Buffer.byteLength(payload, "utf8")),
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (res.statusCode === 401) {
            const err = new Error("HTTP 401");
            err.status = 401;
            reject(err);
            return;
          }
          if (res.statusCode && (res.statusCode < 200 || res.statusCode >= 300)) {
            reject(new Error(`HTTP ${res.statusCode}`));
            return;
          }
          try {
            resolve(text ? JSON.parse(text) : {});
          } catch {
            reject(new Error("invalid JSON response"));
          }
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(15_000, () => req.destroy(new Error("timeout")));
    req.write(payload);
    req.end();
  });
}

/** Test helper */
export function clearQuotaCaches() {
  tokenCache = null;
  quotaCache = null;
  planCache = null;
}