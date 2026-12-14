import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { loadConfig } from './config/env.js';
import { ReplayCache, verifyRequest } from './auth/signing.js';
import { parseEnvelope } from './auth/envelope.js';
import { createProvider, ProviderUnavailable } from './providers/index.js';
import { createLaravelClient } from './tools/laravel.js';
import { buildTools } from './tools/definitions.js';
import { runTurn, summarize } from './agent.js';
import { Context, Settings } from './prompt/index.js';
import { describeError } from './log.js';

const TurnBody = z.object({
  envelope: z.unknown(),
  restaurant_name: z.string().max(120),
  history: z.array(z.object({ role: z.enum(['guest', 'assistant']), text: z.string().max(2000) })).max(30).default([]),
  message: z.string().min(1).max(1000),
  settings: Settings.prefault({}),
  context: Context.prefault({}),
});

const SummarizeBody = z.object({
  previous: z.string().max(1500).default(''),
  messages: z.array(z.object({ role: z.enum(['guest', 'assistant']), text: z.string().max(2000) })).min(1).max(40),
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

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new ProviderUnavailable('turn timed out', 'upstream')), ms); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export function createApp(env: NodeJS.ProcessEnv = process.env) {
  const config = loadConfig(env);
  const replay = new ReplayCache();
  const callTool = createLaravelClient({ baseUrl: config.laravelUrl, secret: config.internalSecret, timeoutMs: config.toolTimeoutMs });

  return createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    if (req.method === 'GET' && path === '/health') return send(res, 200, { status: 'ok', provider: config.provider });
    if (req.method !== 'POST' || (path !== '/internal/ai/turn' && path !== '/internal/ai/summarize')) return send(res, 404, { error: 'not_found' });

    let raw: string;
    try { raw = await readBody(req); } catch { return send(res, 413, { error: 'invalid' }); }

    const verdict = verifyRequest(req.headers, 'POST', path, raw, config.internalSecret, replay);
    if (!verdict.ok) {
      console.error(`turn refused: ${verdict.reason} (check AI_INTERNAL_SECRET matches in backend/.env and docker/.env)`);
      return send(res, 401, { error: 'unauthorized' });
    }

    try {
      if (path === '/internal/ai/summarize') {
        const part = SummarizeBody.parse(JSON.parse(raw));
        return send(res, 200, await within(config.turnTimeoutMs, summarize(createProvider(config), part.previous, part.messages)));
      }
      const body = TurnBody.parse(JSON.parse(raw));
      const envelope = parseEnvelope(body.envelope);
      const provider = createProvider(config);
      const out = await within(config.turnTimeoutMs, runTurn(provider, buildTools(envelope, callTool), {
        restaurantName: body.restaurant_name, history: body.history, message: body.message, settings: body.settings, context: body.context,
      }));
      return send(res, 200, out);
    } catch (err) {
      console.error(`turn failed: ${describeError(err)}`);
      // The reason goes to Laravel for the owner's error list, with keys removed.
      if (err instanceof ProviderUnavailable) {
        return send(res, 503, { error: 'unavailable', kind: err.kind, detail: describeError(err.detail ?? err.message).slice(0, 280) });
      }
      if (err instanceof z.ZodError || err instanceof SyntaxError) return send(res, 422, { error: 'invalid' });
      return send(res, 500, { error: 'internal' });
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const config = loadConfig();
  createApp().listen(config.port, '0.0.0.0', () => console.log(`ai-service listening on ${config.port} (${config.provider})`));
}
