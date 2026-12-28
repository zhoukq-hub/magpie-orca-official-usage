import { spawn } from "node:child_process";
import http from "node:http";
import https from "node:https";

export const TRANSPORT_UA = "magpie-orca-official-usage/0.2.1";

/**
 * @returns {Promise<{ status: number, body: unknown, text: string }>}
 */
export async function requestJson(url, { method = "GET", headers = {}, body, timeoutMs = 15_000 } = {}) {
  const payload = body != null ? JSON.stringify(body) : null;
  const merged = {
    Accept: "application/json",
    "User-Agent": TRANSPORT_UA,
    ...headers,
  };
  if (payload) {
    merged["Content-Type"] = "application/json";
    merged["Content-Length"] = String(Buffer.byteLength(payload, "utf8"));
  }
  return nodeRequest(url, method, merged, payload, timeoutMs);
}

export async function postJsonWithCurlFallback(url, { headers = {}, body, timeoutMs = 15_000 } = {}) {
  let res = await requestJson(url, { method: "POST", headers, body, timeoutMs });
  if (res.status === 403 && process.platform === "win32") {
    res = await curlPostJson(url, headers, body != null ? JSON.stringify(body) : "[]", timeoutMs);
  }
  if (res.status < 200 || res.status >= 300) {
    const msg =
      res.body?.error ||
      res.body?.message ||
      res.body?.permission_error ||
      res.text?.slice(0, 200) ||
      `HTTP ${res.status}`;
    const err = new Error(String(msg));
    err.status = res.status;
    err.body = res.body;
    throw err;
  }
  return res.body;
}

function nodeRequest(url, method, headers, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const lib = target.protocol === "https:" ? https : http;
    const req = lib.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === "https:" ? 443 : 80),
        path: `${target.pathname}${target.search}`,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let parsed = null;
          try {
            parsed = text ? JSON.parse(text) : null;
          } catch {
            parsed = { raw: text.slice(0, 500) };
          }
          resolve({ status: res.statusCode ?? 0, body: parsed, text });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error("timeout"));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

function curlPostJson(url, headers, payload, timeoutMs) {
  return new Promise((resolve, reject) => {
    const curl =
      process.env.SystemRoot && process.platform === "win32"
        ? `${process.env.SystemRoot}\\System32\\curl.exe`
        : "curl";
    const args = [
      "-sS",
      "-X",
      "POST",
      url,
      "--noproxy",
      "*",
      "-w",
      "\n%{http_code}",
      "--max-time",
      String(Math.max(1, Math.ceil(timeoutMs / 1000))),
      "-H",
      "Content-Type: application/json",
      "-H",
      `User-Agent: ${TRANSPORT_UA}`,
      "--data-binary",
      "@-",
    ];
    const auth = headers.Authorization || headers.authorization;
    if (auth) args.push("-H", `Authorization: ${auth}`);

    const child = spawn(curl, args, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (c) => {
      out += c;
    });
    child.stderr.on("data", (c) => {
      err += c;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(err.trim() || `curl exit ${code}`));
        return;
      }
      const trimmed = out.replace(/\r?\n$/, "");
      const lastNl = trimmed.lastIndexOf("\n");
      const httpCode =
        lastNl >= 0 ? Number(trimmed.slice(lastNl + 1)) : 200;
      const jsonText = lastNl >= 0 ? trimmed.slice(0, lastNl) : trimmed;
      let body = null;
      try {
        body = jsonText ? JSON.parse(jsonText) : null;
      } catch {
        body = { raw: jsonText.slice(0, 500) };
      }
      resolve({ status: Number.isFinite(httpCode) ? httpCode : 0, body, text: jsonText });
    });
    child.stdin.end(payload || "");
  });
}