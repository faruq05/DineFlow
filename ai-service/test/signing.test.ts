import { describe, expect, it } from 'vitest';
import { ReplayCache, sign, verifyRequest, HEADER_REQUEST_ID, HEADER_SIGNATURE, HEADER_TIMESTAMP } from '../src/auth/signing.js';

const secret = 'a'.repeat(40);
const now = 1_800_000_000_000;
const body = JSON.stringify({ message: 'hi' });
const headersFor = (ts: number, id: string, b = body, s = secret) => ({
  [HEADER_TIMESTAMP]: String(ts), [HEADER_REQUEST_ID]: id, [HEADER_SIGNATURE]: sign(s, 'POST', '/internal/ai/turn', ts, id, b),
});

describe('request signing', () => {
  it('accepts a valid signature', () => {
    const r = verifyRequest(headersFor(now / 1000, 'r1'), 'POST', '/internal/ai/turn', body, secret, new ReplayCache(), now);
    expect(r).toEqual({ ok: true });
  });
  it('rejects a changed body', () => {
    const r = verifyRequest(headersFor(now / 1000, 'r2'), 'POST', '/internal/ai/turn', body + ' ', secret, new ReplayCache(), now);
    expect(r).toEqual({ ok: false, reason: 'bad_signature' });
  });
  it('rejects a different path or method', () => {
    const h = headersFor(now / 1000, 'r3');
    expect(verifyRequest(h, 'POST', '/internal/ai/tools/x', body, secret, new ReplayCache(), now)).toEqual({ ok: false, reason: 'bad_signature' });
    expect(verifyRequest(h, 'GET', '/internal/ai/turn', body, secret, new ReplayCache(), now)).toEqual({ ok: false, reason: 'bad_signature' });
  });
  it('rejects the wrong secret', () => {
    const r = verifyRequest(headersFor(now / 1000, 'r4', body, 'b'.repeat(40)), 'POST', '/internal/ai/turn', body, secret, new ReplayCache(), now);
    expect(r).toEqual({ ok: false, reason: 'bad_signature' });
  });
  it('rejects a request older than 60 seconds, and one from the future', () => {
    const cache = new ReplayCache();
    expect(verifyRequest(headersFor(now / 1000 - 61, 'r5'), 'POST', '/internal/ai/turn', body, secret, cache, now)).toEqual({ ok: false, reason: 'stale' });
    expect(verifyRequest(headersFor(now / 1000 + 61, 'r6'), 'POST', '/internal/ai/turn', body, secret, cache, now)).toEqual({ ok: false, reason: 'stale' });
  });
  it('rejects a replayed request id', () => {
    const cache = new ReplayCache();
    const h = headersFor(now / 1000, 'r7');
    expect(verifyRequest(h, 'POST', '/internal/ai/turn', body, secret, cache, now)).toEqual({ ok: true });
    expect(verifyRequest(h, 'POST', '/internal/ai/turn', body, secret, cache, now + 1000)).toEqual({ ok: false, reason: 'replay' });
  });
  it('rejects missing headers', () => {
    expect(verifyRequest({}, 'POST', '/internal/ai/turn', body, secret, new ReplayCache(), now)).toEqual({ ok: false, reason: 'missing' });
  });
});
