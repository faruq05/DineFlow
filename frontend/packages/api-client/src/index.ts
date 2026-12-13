/** The one HTTP client for DineFlow's API (/api/v1), shared by the diner and staff apps. */
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export interface Request { method?: string; body?: unknown; headers?: Record<string, string> }

/** `token` returns the staff bearer token; leave it out for the public diner API. */
export function createApi(token?: () => string | null) {
  return async function api<T>(path: string, init: Request = {}): Promise<T> {
    const bearer = token?.();
    const form = typeof FormData !== "undefined" && init.body instanceof FormData;
    const res = await fetch(`/api/v1${path}`, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(init.body && !form ? { "Content-Type": "application/json" } : {}),
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...init.headers,
      },
      body: form ? (init.body as FormData) : init.body ? JSON.stringify(init.body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const first = data?.errors ? (Object.values(data.errors)[0] as string[])[0] : data?.message;
      // A server error can carry internal detail, so it is never shown.
      throw new ApiError(res.status, res.status === 429 ? "Too many tries. Please wait a moment." : (res.status < 500 && first) || "Something went wrong. Please try again.");
    }
    return data as T;
  };
}

/** Random hex for Idempotency-Key. crypto.randomUUID needs https; phones on a LAN use http during testing. */
export const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
