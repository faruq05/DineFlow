// HMAC request signing between Laravel and this service.
// Canonical string: METHOD \n PATH \n TIMESTAMP \n REQUEST_ID \n SHA256(BODY)
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const HEADER_TIMESTAMP = 'x-dineflow-timestamp';
export const HEADER_REQUEST_ID = 'x-dineflow-request-id';
export const HEADER_SIGNATURE = 'x-dineflow-signature';

export const MAX_SKEW_SECONDS = 60;

export function bodyHash(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('hex');
}

export function canonical(method: string, path: string, timestamp: number, requestId: string, body: string): string {
  return [method.toUpperCase(), path, String(timestamp), requestId, bodyHash(body)].join('\n');
}

export function sign(secret: string, method: string, path: string, timestamp: number, requestId: string, body: string): string {
  return createHmac('sha256', secret).update(canonical(method, path, timestamp, requestId, body)).digest('hex');
}

export type VerifyResult = { ok: true } | { ok: false; reason: 'missing' | 'stale' | 'bad_signature' | 'replay' };

// Replay cache: request ids seen within the skew window. Bounded by pruning on each check.
export class ReplayCache {
  private seen = new Map<string, number>();
  constructor(private windowMs = MAX_SKEW_SECONDS * 1000) {}

  /** Returns true the first time an id is seen inside the window. */
  remember(requestId: string, nowMs: number): boolean {
    for (const [id, at] of this.seen) {
      if (nowMs - at > this.windowMs) this.seen.delete(id);
    }
    if (this.seen.has(requestId)) return false;
    this.seen.set(requestId, nowMs);
    return true;
  }
}

export function verifyRequest(
  headers: Record<string, string | string[] | undefined>,
  method: string,
  path: string,
  body: string,
  secret: string,
  replay: ReplayCache,
  nowMs: number = Date.now(),
): VerifyResult {
  const ts = first(headers[HEADER_TIMESTAMP]);
  const requestId = first(headers[HEADER_REQUEST_ID]);
  const signature = first(headers[HEADER_SIGNATURE]);
  if (!ts || !requestId || !signature || !/^\d+$/.test(ts)) return { ok: false, reason: 'missing' };

  const timestamp = Number(ts);
  if (Math.abs(nowMs / 1000 - timestamp) > MAX_SKEW_SECONDS) return { ok: false, reason: 'stale' };

  const expected = sign(secret, method, path, timestamp, requestId, body);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: 'bad_signature' };

  if (!replay.remember(requestId, nowMs)) return { ok: false, reason: 'replay' };
  return { ok: true };
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
