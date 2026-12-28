import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
let starting = null;

export default {
  id: "magpie-orca-official-usage",
  server: async (_input, options) => {
    if (!starting) {
      const n = Number(options?.port);
      const port = Number.isInteger(n) && n > 0 && n < 65536 ? n : undefined;
      starting = import(pathToFileURL(path.join(here, "lib/server.mjs")).href)
        .then((m) =>
          m.startServer({
            port,
            ledgerPath: options?.ledgerPath,
            gateway: options?.gateway,
            syncIntervalSec: options?.syncIntervalSec,
            providerLabel: options?.providerLabel,
          }),
        )
        .then((port) => ({ ok: true, port }))
        .catch((err) => {
          starting = null;
          console.error("[magpie-orca-official-usage] server not started:", err?.message || err);
          throw err;
        });
    }
    return starting;
  },
};