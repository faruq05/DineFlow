import { ApiError, createApi } from "@dineflow/api-client";

export { ApiError, newKey } from "@dineflow/api-client";
const base = createApi();

/** localStorage that never throws (private browsing, blocked storage). */
export const store = {
  get<T>(key: string, fallback: T): T {
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
  },
  set(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not saved */ }
  },
};

/** One guest token per phone per table, issued by the server and kept in this browser. */
const guestKey = (table: string) => `dineflow.guest.${table}`;
const issuing = new Map<string, Promise<string>>();

function guestToken(table: string): Promise<string> {
  const saved = store.get<string>(guestKey(table), "");
  if (saved) return Promise.resolve(saved);
  let pending = issuing.get(table);
  if (!pending) {
    pending = base<{ guest_token: string }>(`/t/${table}/guests`, { method: "POST" })
      .then((r) => { store.set(guestKey(table), r.guest_token); return r.guest_token; })
      .finally(() => issuing.delete(table));
    issuing.set(table, pending);
  }
  return pending;
}

/**
 * The diner API. The QR token in the path says which table; calls under /t/{token} also send
 * this guest's token, which owns the cart lines it adds. A rejected token is replaced once.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}, retried = false): Promise<T> {
  const table = /^\/t\/([^/]+)/.exec(path)?.[1];
  if (!table) return base<T>(path, init);
  const guest = await guestToken(table);
  try {
    return await base<T>(path, { ...init, headers: { ...init.headers, "X-Guest-Token": guest } });
  } catch (e) {
    if (!retried && e instanceof ApiError && e.status === 401) {
      store.set(guestKey(table), "");
      return api<T>(path, init, true);
    }
    throw e;
  }
}
