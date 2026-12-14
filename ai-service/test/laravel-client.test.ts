import { describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createLaravelClient } from '../src/tools/laravel.js';
import { ReplayCache, verifyRequest } from '../src/auth/signing.js';

const secret = 's'.repeat(40);
const envelope = { tenant_id: 1, dining_table_id: 2, guest_id: 3, conversation_id: 'c', exp: 2_000_000_000 };

// A stand-in for Laravel's internal route: it only checks the signature the same way Laravel will.
function fakeLaravel(reply: (path: string, parsed: any) => { status: number; body: unknown }) {
  const replay = new ReplayCache();
  return new Promise<{ url: string; close: () => void }>((resolve) => {
    const s = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const v = verifyRequest(req.headers, req.method ?? '', req.url ?? '', raw, secret, replay);
        if (!v.ok) { res.writeHead(401); res.end('{}'); return; }
        const r = reply(req.url ?? '', JSON.parse(raw));
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.body));
      });
    }).listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${(s.address() as AddressInfo).port}`, close: () => s.close() }));
  });
}

describe('Laravel tool client', () => {
  it('signs the call and sends the envelope with the arguments', async () => {
    let seen: any;
    const srv = await fakeLaravel((path, parsed) => { seen = { path, parsed }; return { status: 200, body: { data: [{ id: 'd1' }] } }; });
    const call = createLaravelClient({ baseUrl: srv.url, secret, timeoutMs: 2000 });
    const r = await call('search_menu', { query: 'biryani' }, envelope);
    srv.close();
    expect(r).toEqual({ ok: true, data: [{ id: 'd1' }] });
    expect(seen.path).toBe('/internal/ai/tools/search_menu');
    expect(seen.parsed.envelope.tenant_id).toBe(1);
    expect(seen.parsed.arguments).toEqual({ query: 'biryani' });
  });
  it('returns a typed error from Laravel', async () => {
    const srv = await fakeLaravel(() => ({ status: 404, body: { error: 'not_found' } }));
    const r = await createLaravelClient({ baseUrl: srv.url, secret, timeoutMs: 2000 })('get_dish_details', { item_id: 'x' }, envelope);
    srv.close();
    expect(r).toEqual({ ok: false, error: 'not_found' });
  });
  it('fails closed when the secret does not match', async () => {
    const srv = await fakeLaravel(() => ({ status: 200, body: { data: 1 } }));
    const r = await createLaravelClient({ baseUrl: srv.url, secret: 'z'.repeat(40), timeoutMs: 2000 })('search_menu', { query: 'a' }, envelope);
    srv.close();
    expect(r.ok).toBe(false);
  });
  it('times out without throwing', async () => {
    const r = await createLaravelClient({ baseUrl: 'http://127.0.0.1:1', secret, timeoutMs: 300 })('search_menu', { query: 'a' }, envelope);
    expect(r).toEqual({ ok: false, error: 'timeout' });
  });
});
