import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { modelNameFromStoreBytes } from "./cursor-log-parse.mjs";

const storeModelCache = new Map();

export function getCursorConfigDir() {
  if (process.env.CURSOR_CONFIG_DIR) {
    return path.resolve(process.env.CURSOR_CONFIG_DIR);
  }
  return path.join(os.homedir(), ".cursor");
}

/**
 * @param {string} conversationId
 * @param {{ cursorConfigDir?: string }} [opts]
 */
export async function resolveModelFromStore(conversationId, opts = {}) {
  if (!conversationId) return null;
  const key = `${opts.cursorConfigDir || getCursorConfigDir()}::${conversationId}`;
  if (storeModelCache.has(key)) return storeModelCache.get(key);

  const base = opts.cursorConfigDir || getCursorConfigDir();
  const candidates = [
    path.join(base, "acp-sessions", conversationId, "store.db"),
    path.join(base, "chats", conversationId, "store.db"),
  ];

  const chatsRoot = path.join(base, "chats");
  try {
    const entries = await fs.readdir(chatsRoot, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.isDirectory()) {
        candidates.push(path.join(chatsRoot, ent.name, conversationId, "store.db"));
      }
    }
  } catch {
    // ignore
  }

  for (const p of candidates) {
    try {
      const buf = await fs.readFile(p);
      const model = modelNameFromStoreBytes(buf);
      if (model) {
        storeModelCache.set(key, model);
        return model;
      }
    } catch {
      // next
    }
  }
  storeModelCache.set(key, null);
  return null;
}

/** Test helper */
export function clearStoreModelCache() {
  storeModelCache.clear();
}