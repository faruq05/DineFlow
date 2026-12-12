/** Thin client for the public diner API (/api/v1/t/{token}). Vite proxies /api to the backend. */
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    method: init.method ?? "GET",
    headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const first = data?.errors ? (Object.values(data.errors)[0] as string[])[0] : data?.message;
    throw new ApiError(res.status, res.status === 429 ? "Too many tries. Please wait a moment." : (res.status < 500 && first) || "Something went wrong. Please try again.");
  }
  return data as T;
}
