const syncMeta = document.getElementById("sync-meta");
const syncErrors = document.getElementById("sync-errors");
const syncBanner = document.getElementById("sync-banner");
const syncBtn = document.getElementById("sync-now");
const tbody = document.querySelector("#usage-table tbody");
const usageEmpty = document.getElementById("usage-empty");
const usageCaption = document.getElementById("usage-caption");

function fmt(n) {
  if (n == null) return "\u2014";
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString() : "\u2014";
}

function renderSync(status) {
  syncMeta.innerHTML = "";
  const last = status?.lastSync;
  const ledger = status?.ledger;
  const rows = [
    ["Ledger", status?.ledgerPath || "\u2014"],
    ["Provider", status?.provider || "\u2014"],
    ["Ledger lines", ledger ? String(ledger.lineCount) : "\u2014"],
    ["Pending bytes", ledger ? String(ledger.pendingBytes) : "\u2014"],
    ["Last sync", last?.at || "never"],
    ["OK", last ? (last.ok ? "yes" : "no") : "\u2014"],
    ["Ingested", last != null ? String(last.ingested ?? 0) : "\u2014"],
    ["Skipped", last != null ? String(last.skipped ?? 0) : "\u2014"],
    ["Gateway", last?.gateway || "\u2014"],
  ];
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    syncMeta.append(dt, dd);
  }
  syncErrors.innerHTML = "";
  const errs = last?.errors || [];
  for (const err of errs) {
    const li = document.createElement("li");
    li.textContent = err;
    syncErrors.append(li);
  }
  if (syncBanner) {
    if (!last) {
      syncBanner.textContent = "No sync has run yet. Use Sync now or wait for the background interval.";
      syncBanner.dataset.state = "idle";
    } else if (!last.ok && errs.length) {
      syncBanner.textContent = `Last sync failed (${errs[0]}).`;
      syncBanner.dataset.state = "error";
    } else if (last.ok && last.ingested > 0) {
      syncBanner.textContent = `Last sync ingested ${last.ingested} record(s).`;
      syncBanner.dataset.state = "ok";
    } else if (ledger?.pendingBytes > 0) {
      syncBanner.textContent = `${ledger.pendingBytes} byte(s) in ledger not yet ingested.`;
      syncBanner.dataset.state = "pending";
    } else {
      syncBanner.textContent = "Sync idle; ledger matches ingest offset.";
      syncBanner.dataset.state = "ok";
    }
  }
}

function renderUsage(data) {
  tbody.innerHTML = "";
  const rows = (data?.rows || []).slice(0, 80);
  usageEmpty.hidden = rows.length > 0;
  if (usageCaption) {
    usageCaption.textContent = data?.source === "ledger"
      ? `Showing ${rows.length} of ${data.ledgerLineCount ?? rows.length} ledger line(s) (newest first).`
      : "";
  }
  for (const r of rows) {
    const tr = document.createElement("tr");
    tr.innerHTML = `<td>${escape(r.t || "")}</td><td>${escape(r.agent || "")}</td><td>${escape(r.model || "")}</td><td>${fmt(r.in)}</td><td>${fmt(r.out)}</td><td>${fmt(r.cache_read)}</td>`;
    tbody.append(tr);
  }
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

async function refresh() {
  const status = await fetch("/api/status").then((r) => r.json());
  renderSync(status);
  const usage = await fetch("/api/usage?period=today").then((r) => r.json());
  renderUsage(usage);
}

syncBtn.addEventListener("click", async () => {
  syncBtn.disabled = true;
  try {
    await fetch("/api/sync", { method: "POST" });
    await refresh();
  } finally {
    syncBtn.disabled = false;
  }
});

refresh().catch((e) => {
  if (syncBanner) {
    syncBanner.textContent = `UI error: ${e?.message || e}`;
    syncBanner.dataset.state = "error";
  }
});
setInterval(() => refresh().catch(() => {}), 25_000);