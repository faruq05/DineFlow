import { createApi } from "@dineflow/api-client";

export { ApiError, newKey } from "@dineflow/api-client";
/** The public diner API: the QR token in the path is the only credential. */
export const api = createApi();

/** localStorage that never throws (private browsing, blocked storage). */
export const store = {
  get<T>(key: string, fallback: T): T {
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
  },
  set(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* not saved */ }
  },
};
