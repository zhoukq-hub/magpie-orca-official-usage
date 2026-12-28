const syncMeta = document.getElementById("sync-meta");
const syncErrors = document.getElementById("sync-errors");
const syncBtn = document.getElementById("sync-now");
const tbody = document.querySelector("#usage-table tbody");
const usageEmpty = document.getElementById("usage-empty");

function fmt(n) {
  if (n == null) return "—";
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString() : "—";
}

function renderSync(status) {
  syncMeta.innerHTML = "";
  const last = status?.lastSync;
  const rows = [
    ["Ledger", status?.ledgerPath || "—"],
    ["Provider", status?.provider || "—"],
    ["Last sync", last?.at || "never"],
    ["Ingested (last)", String(last?.ingested ?? "—")],
    ["Gateway", last?.gateway || "—"],
  ];
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    syncMeta.append(dt, dd);
  }
  syncErrors.innerHTML = "";
  for (const err of last?.errors || []) {
    const li = document.createElement("li");
    li.textContent = err;
    syncErrors.append(li);
  }
}

function renderUsage(data) {
  tbody.innerHTML = "";
  const rows = (data?.rows || []).slice(0, 80);
  usageEmpty.hidden = rows.length > 0;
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

refresh().catch(() => {});
setInterval(() => refresh().catch(() => {}), 25_000);