import { ApiError, createApi } from "@dineflow/api-client";
import { tr } from "@dineflow/i18n";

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
export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  try { return await send<T>(path, init); } catch (e) { throw translated(e); }
}

/** The server writes its messages in English; a message with a Bangla entry is shown in Bangla. */
function translated(e: unknown): unknown {
  return e instanceof ApiError ? new ApiError(e.status, tr(e.message)) : e;
}

async function send<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}, retried = false): Promise<T> {
  const table = /^\/t\/([^/]+)/.exec(path)?.[1];
  if (!table) return base<T>(path, init);
  const guest = await guestToken(table);
  try {
    return await base<T>(path, { ...init, headers: { ...init.headers, "X-Guest-Token": guest } });
  } catch (e) {
    if (!retried && e instanceof ApiError && e.status === 401) {
      store.set(guestKey(table), "");
      return send<T>(path, init, true);
    }
    throw e;
  }
}

/**
 * A POST answered as server-sent events: "delta" pieces, then one "done" (returned) or "error".
 * A stream that ends without either is a failure, so half a reply never counts as the answer.
 */
export async function apiStream<T>(path: string, body: unknown, onDelta: (text: string) => void, signal?: AbortSignal, extra: Record<string, string> = {}, retried = false): Promise<T> {
  const table = /^\/t\/([^/]+)/.exec(path)![1]!;
  const res = await fetch(`/api/v1${path}`, {
    method: "POST",
    headers: { Accept: "text/event-stream", "Content-Type": "application/json", "X-Guest-Token": await guestToken(table), ...extra },
    body: JSON.stringify(body),
    signal,
  });
  if (res.status === 401 && !retried) {
    store.set(guestKey(table), "");
    return apiStream<T>(path, body, onDelta, signal, extra, true);
  }
  if (!res.ok || !res.body) throw new ApiError(res.status, "Something went wrong. Please try again.");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) throw new ApiError(503, "The reply stopped before it was complete.");
    buffer += decoder.decode(value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (!event || data === undefined) continue; // a heartbeat
      const parsed = JSON.parse(data);
      if (event === "delta") onDelta(parsed.text);
      else if (event === "done") return parsed as T;
      else throw new ApiError(503, parsed.message);
    }
  }
}
