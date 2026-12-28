(async () => {
  const DEFAULT_PORT = 3468;
  let port = DEFAULT_PORT;
  let lang = "en";
  const words = {
    en: {
      title: "Orca Official Usage",
      connecting: "Connecting to local sync service…",
      stopped: (p) => `Local service not running (127.0.0.1:${p}).`,
      retry: "Retry",
    },
    zh: {
      title: "Orca 官方用量",
      connecting: "正在连接本地同步服务…",
      stopped: (p) => `本地服务未运行（127.0.0.1:${p}）。`,
      retry: "重试",
    },
  };

  try {
    const current = await window.magpie?.ready;
    if (current?.lang) lang = String(current.lang).toLowerCase().startsWith("zh") ? "zh" : "en";
  } catch {
    /* ok */
  }
  try {
    const options = await window.magpie?.options?.get?.();
    const value = Number(options?.port);
    if (Number.isInteger(value) && value > 0 && value < 65536) port = value;
  } catch {
    /* ok */
  }

  const text = words[lang];
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = text.title;
  document.getElementById("title").textContent = text.title;
  document.getElementById("said").textContent = text.connecting;
  document.getElementById("retry").textContent = text.retry;

  let service = "";
  try {
    const value = window.magpie?.service;
    if (typeof value === "string" && /^https?:\/\//.test(value)) service = value;
  } catch {
    /* ok */
  }

  const target = service || `http://127.0.0.1:${port}/`;
  const timer = setTimeout(() => {
    document.getElementById("said").textContent = text.stopped(port);
    document.getElementById("retry").style.display = "inline-block";
  }, 5000);
  document.getElementById("retry")?.addEventListener("click", () => {
    clearTimeout(timer);
    location.reload();
  });
  location.replace(new URL(target, location.href).href);
})();