const syncMeta = document.getElementById("sync-meta");
const scanMeta = document.getElementById("scan-meta");
const syncErrors = document.getElementById("sync-errors");
const syncBanner = document.getElementById("sync-banner");
const quotaBanner = document.getElementById("quota-banner");
const quotaMeta = document.getElementById("quota-meta");
const syncBtn = document.getElementById("sync-now");
const tbody = document.querySelector("#usage-table tbody");
const usageEmpty = document.getElementById("usage-empty");
const usageCaption = document.getElementById("usage-caption");

let refreshInFlight = false;

function fmt(n) {
  if (n == null) return "\u2014";
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString() : "\u2014";
}

function fmtLocal(iso) {
  if (!iso) return "\u2014";
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? d.toLocaleString() : String(iso);
}

function fillDl(el, rows) {
  el.innerHTML = "";
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    el.append(dt, dd);
  }
}

function renderQuota(q) {
  if (!quotaBanner) return;
  if (!q) {
    quotaBanner.textContent = "额度数据不可用";
    quotaBanner.dataset.state = "idle";
    return;
  }
  if (!q.ok) {
    quotaBanner.textContent = q.error || "无法读取 Cursor 账号额度";
    quotaBanner.dataset.state = "error";
    fillDl(quotaMeta, [["更新时间", fmtLocal(q.fetchedAt)]]);
    return;
  }
  quotaBanner.textContent = q.displayMessage || "额度已更新";
  quotaBanner.dataset.state = "ok";
  fillDl(quotaMeta, [
    ["套餐", q.planName || "\u2014"],
    ["总用量", q.totalPercentUsed != null ? `${q.totalPercentUsed}%` : "\u2014"],
    ["Auto 用量", q.autoPercentUsed != null ? `${q.autoPercentUsed}%` : "\u2014"],
    ["周期结束", fmtLocal(q.billingCycleEnd)],
    ["更新时间", fmtLocal(q.fetchedAt)],
  ]);
}

function renderSync(status) {
  const last = status?.lastSync;
  const scan = status?.lastScan;
  const ledger = status?.ledger;
  fillDl(syncMeta, [
    ["账本路径", status?.ledgerPath || "\u2014"],
    ["Provider", status?.provider || "\u2014"],
    ["账本行数", ledger ? String(ledger.lineCount) : "\u2014"],
    ["待同步字节", ledger ? String(ledger.pendingBytes) : "\u2014"],
    ["上次同步", last?.at ? fmtLocal(last.at) : "从未"],
    ["同步成功", last ? (last.ok ? "是" : "否") : "\u2014"],
    ["已推送", last != null ? String(last.ingested ?? 0) : "\u2014"],
    ["跳过", last != null ? String(last.skipped ?? 0) : "\u2014"],
    ["Gateway", last?.gateway || "\u2014"],
  ]);
  fillDl(scanMeta, [
    ["上次扫描", scan?.at ? fmtLocal(scan.at) : "从未"],
    ["扫描文件数", scan ? String(scan.scannedFiles ?? 0) : "\u2014"],
    ["新增记录", scan ? String(scan.newRecords ?? 0) : "\u2014"],
    ["跳过重复", scan ? String(scan.skipped ?? 0) : "\u2014"],
  ]);
  syncErrors.innerHTML = "";
  const errs = [...(last?.errors || []), ...(scan?.errors || [])];
  for (const err of errs) {
    const li = document.createElement("li");
    li.textContent = err;
    syncErrors.append(li);
  }
  if (syncBanner) {
    if (!last && !scan) {
      syncBanner.textContent = "尚未运行。点击「立即同步」或等待后台定时任务。";
      syncBanner.dataset.state = "idle";
    } else if (errs.length && last && !last.ok) {
      syncBanner.textContent = `同步失败：${errs[0]}`;
      syncBanner.dataset.state = "error";
    } else if (last?.ok && last.ingested > 0) {
      syncBanner.textContent = `上次同步已推送 ${last.ingested} 条。`;
      syncBanner.dataset.state = "ok";
    } else if (ledger?.pendingBytes > 0) {
      syncBanner.textContent = `账本尚有 ${ledger.pendingBytes} 字节未推送。`;
      syncBanner.dataset.state = "pending";
    } else {
      syncBanner.textContent = "同步空闲；账本与 ingest 偏移一致。";
      syncBanner.dataset.state = "ok";
    }
  }
}

function surfaceBadge(surface) {
  if (!surface) return "\u2014";
  return `<span class="badge">${escape(surface)}</span>`;
}

function renderUsage(data) {
  tbody.innerHTML = "";
  const rows = (data?.rows || []).slice(0, 80);
  usageEmpty.hidden = rows.length > 0;
  if (usageCaption) {
    usageCaption.textContent =
      data?.source === "ledger"
        ? `显示最新 ${rows.length} 条，共 ${data.ledgerLineCount ?? rows.length} 行账本记录。`
        : "";
  }
  for (const r of rows) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${escape(fmtLocal(r.t))}</td><td>${surfaceBadge(r.surface)}</td><td>${escape(r.model || "")}</td><td>${fmt(r.in)}</td><td>${fmt(r.out)}</td><td>${fmt(r.cache_read)}</td><td>${fmt(r.cache_write)}</td><td>${fmt(r.ttft_ms)}</td><td>${fmt(r.ms)}</td>`;
    tbody.append(tr);
  }
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function fetchJson(url, opts) {
  const res = await fetch(url, opts);
  let body;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const msg = body?.error || body?.message || `HTTP ${res.status}`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return body;
}

async function refresh() {
  if (refreshInFlight) return;
  refreshInFlight = true;
  try {
    const status = await fetchJson("/api/status");
    renderQuota(status.quota);
    renderSync(status);
    const usage = await fetchJson("/api/usage");
    renderUsage(usage);
  } finally {
    refreshInFlight = false;
  }
}

syncBtn.addEventListener("click", async () => {
  syncBtn.disabled = true;
  try {
    await fetchJson("/api/sync", { method: "POST" });
    await refresh();
  } catch (e) {
    if (syncBanner) {
      syncBanner.textContent = `同步请求失败：${e?.message || e}`;
      syncBanner.dataset.state = "error";
    }
  } finally {
    syncBtn.disabled = false;
  }
});

refresh().catch((e) => {
  if (syncBanner) {
    syncBanner.textContent = `界面错误：${e?.message || e}`;
    syncBanner.dataset.state = "error";
  }
});
setInterval(() => refresh().catch(() => {}), 15_000);