// Calls Laravel's internal tool routes. Laravel is the single source of truth: prices,
// availability, allergens and ownership all come from its answers, never from the model.
import { randomUUID } from 'node:crypto';
import { sign, HEADER_REQUEST_ID, HEADER_SIGNATURE, HEADER_TIMESTAMP } from '../auth/signing.js';
import type { Envelope } from '../auth/envelope.js';

export type ToolResult =
  | { ok: true; data: unknown }
  | { ok: false; error: 'not_found' | 'unavailable' | 'not_allowed' | 'invalid' | 'timeout' };

export interface LaravelClientOptions {
  baseUrl: string;
  secret: string;
  timeoutMs: number;
  fetchImpl?: typeof fetch;
}

export function createLaravelClient(opts: LaravelClientOptions) {
  const doFetch = opts.fetchImpl ?? fetch;
  return async function callTool(name: string, args: unknown, envelope: Envelope): Promise<ToolResult> {
    const path = `/internal/ai/tools/${name}`;
    const body = JSON.stringify({ envelope, arguments: args });
    const ts = Math.floor(Date.now() / 1000);
    const id = randomUUID();
    try {
      const res = await doFetch(opts.baseUrl + path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          [HEADER_TIMESTAMP]: String(ts),
          [HEADER_REQUEST_ID]: id,
          [HEADER_SIGNATURE]: sign(opts.secret, 'POST', path, ts, id, body),
        },
        body,
        signal: AbortSignal.timeout(opts.timeoutMs),
      });
      const json = (await res.json().catch(() => null)) as { data?: unknown; error?: string } | null;
      if (res.ok && json) return { ok: true, data: json.data ?? null };
      const error = json?.error;
      if (error === 'not_found' || error === 'unavailable' || error === 'not_allowed' || error === 'invalid') return { ok: false, error };
      return { ok: false, error: 'unavailable' };
    } catch {
      return { ok: false, error: 'timeout' };
    }
  };
}
