import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { resolveLedgerPath } from "./paths.mjs";
import { ledgerUsageForApi } from "./ledger-view.mjs";
import { getLastSyncResult } from "./sync.mjs";
import { collectAndSync, getLastScanResult } from "./collect-sync.mjs";
import { fetchQuotaSummary } from "./cursor-quota.mjs";
import { scanCursorLogs } from "./cursor-log-scanner.mjs";

const UI_DIR = fileURLToPath(new URL("../ui/", import.meta.url));
const PAGE_DIR = fileURLToPath(new URL("../page/", import.meta.url));

/** @type {ReturnType<typeof createServer> | null} */
let server = null;
/** @type {NodeJS.Timeout | null} */
let timer = null;

let runtime = {
  port: 3468,
  ledgerPath: resolveLedgerPath(""),
  gateway: "",
  providerLabel: "orca-official",
};

export async function startServer(options = {}) {
  const n = Number(options.port);
  if (Number.isInteger(n) && n > 0 && n < 65536) runtime.port = n;
  runtime.ledgerPath = resolveLedgerPath(options.ledgerPath);
  runtime.gateway = String(options.gateway || "").trim();
  runtime.providerLabel = String(options.providerLabel || "orca-official").trim() || "orca-official";

  const intervalSec = Math.max(10, Number(options.syncIntervalSec) || 30);

  if (server) return runtime.port;

  server = createServer(async (req, res) => {
    try {
      await handle(req, res);
    } catch (e) {
      sendJson(res, 500, { error: String(e?.message || e) });
    }
  });

  await new Promise((resolve, reject) => {
    server.listen(runtime.port, "127.0.0.1", () => resolve());
    server.on("error", reject);
  });

  const tick = () => {
    collectAndSync(runtime).catch(() => {});
  };

  if (timer) clearInterval(timer);
  timer = setInterval(tick, intervalSec * 1000);
  tick();

  return runtime.port;
}

async function handle(req, res) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const pathname = url.pathname;

  if (pathname === "/api/status") {
    const lastSync = getLastSyncResult();
    const lastScan = getLastScanResult();
    let quota = null;
    try {
      quota = await Promise.race([
        fetchQuotaSummary(),
        new Promise((_, rej) => setTimeout(() => rej(new Error("quota timeout")), 5000)),
      ]);
    } catch (e) {
      quota = { ok: false, error: String(e?.message || e), fetchedAt: new Date().toISOString() };
    }
    let ledgerMeta = null;
    try {
      ledgerMeta = await ledgerUsageForApi(runtime.ledgerPath, {
        providerLabel: runtime.providerLabel,
        limit: 1,
      });
    } catch {
      ledgerMeta = null;
    }
    return sendJson(res, 200, {
      ledgerPath: runtime.ledgerPath,
      provider: runtime.providerLabel,
      lastSync,
      lastScan,
      quota,
      ledger: ledgerMeta
        ? {
            lineCount: ledgerMeta.ledgerLineCount,
            pendingBytes: ledgerMeta.pendingBytes,
            syncOffset: ledgerMeta.syncOffset,
            ledgerSize: ledgerMeta.ledgerSize,
          }
        : null,
    });
  }
  if (pathname === "/api/quota") {
    const quota = await fetchQuotaSummary();
    return sendJson(res, 200, quota);
  }
  if (pathname === "/api/sync" && req.method === "POST") {
    const result = await collectAndSync(runtime);
    return sendJson(res, 200, result);
  }
  if (pathname === "/api/scan" && req.method === "POST") {
    const scan = await scanCursorLogs(runtime);
    return sendJson(res, 200, scan);
  }
  if (pathname === "/api/usage") {
    const data = await ledgerUsageForApi(runtime.ledgerPath, {
      providerLabel: runtime.providerLabel,
      lastScan: getLastScanResult(),
    });
    return sendJson(res, 200, data);
  }
  if (pathname === "/" || pathname === "/index.html") {
    const html = await readFile(path.join(UI_DIR, "app.html"), "utf8");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  if (pathname === "/app.js") {
    const js = await readFile(path.join(UI_DIR, "app.js"), "utf8");
    res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8" });
    res.end(js);
    return;
  }
  if (pathname === "/style.css") {
    const css = await readFile(path.join(UI_DIR, "style.css"), "utf8");
    res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
    res.end(css);
    return;
  }
  if (pathname === "/page/icon.svg") {
    const svg = await readFile(path.join(PAGE_DIR, "icon.svg"), "utf8");
    res.writeHead(200, { "Content-Type": "image/svg+xml" });
    res.end(svg);
    return;
  }
  sendJson(res, 404, { error: "not found" });
}

function sendJson(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}