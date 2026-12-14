import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { loadConfig } from './config/env.js';
import { ReplayCache, verifyRequest } from './auth/signing.js';
import { parseEnvelope } from './auth/envelope.js';
import { createProvider, ProviderUnavailable } from './providers/index.js';
import { createLaravelClient } from './tools/laravel.js';
import { buildTools } from './tools/definitions.js';
import { runTurn } from './agent.js';

const TurnBody = z.object({
  envelope: z.unknown(),
  locale: z.string().max(10).default('en'),
  restaurant_name: z.string().max(120),
  history: z.array(z.object({ role: z.enum(['guest', 'assistant']), text: z.string().max(2000) })).max(20).default([]),
  message: z.string().min(1).max(1000),
});

const MAX_BODY = 64 * 1024;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** Short, key-free description of a failure for the container log. */
export function describeError(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return text.replace(/(key=|api[_-]?key"?\s*[:=]\s*"?|Bearer\s+)[A-Za-z0-9_\-]{8,}/gi, '$1[redacted]').slice(0, 400);
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function createApp(env: NodeJS.ProcessEnv = process.env) {
  const config = loadConfig(env);
  const replay = new ReplayCache();
  const callTool = createLaravelClient({ baseUrl: config.laravelUrl, secret: config.internalSecret, timeoutMs: config.toolTimeoutMs });

  return createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    if (req.method === 'GET' && path === '/health') return send(res, 200, { status: 'ok', provider: config.provider });
    if (req.method !== 'POST' || path !== '/internal/ai/turn') return send(res, 404, { error: 'not_found' });

    let raw: string;
    try { raw = await readBody(req); } catch { return send(res, 413, { error: 'invalid' }); }

    const verdict = verifyRequest(req.headers, 'POST', path, raw, config.internalSecret, replay);
    if (!verdict.ok) {
      console.error(`turn refused: ${verdict.reason} (check AI_INTERNAL_SECRET matches in backend/.env and docker/.env)`);
      return send(res, 401, { error: 'unauthorized' });
    }

    try {
      const body = TurnBody.parse(JSON.parse(raw));
      const envelope = parseEnvelope(body.envelope);
      const provider = createProvider(config);
      const out = await Promise.race([
        runTurn(provider, buildTools(envelope, callTool), { locale: body.locale, restaurantName: body.restaurant_name, history: body.history, message: body.message }),
        new Promise<never>((_, rej) => setTimeout(() => rej(new ProviderUnavailable('turn timed out', 'upstream')), config.turnTimeoutMs)),
      ]);
      return send(res, 200, out);
    } catch (err) {
      console.error(`turn failed: ${describeError(err)}`);
      if (err instanceof ProviderUnavailable) return send(res, 503, { error: 'unavailable', kind: err.kind });
      if (err instanceof z.ZodError || err instanceof SyntaxError) return send(res, 422, { error: 'invalid' });
      return send(res, 500, { error: 'internal' });
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const config = loadConfig();
  createApp().listen(config.port, '0.0.0.0', () => console.log(`ai-service listening on ${config.port} (${config.provider})`));
}
