import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';
import { describeConfig, loadConfig, withOverrides } from './config/env.js';
import { ReplayCache, verifyRequest } from './auth/signing.js';
import { parseEnvelope } from './auth/envelope.js';
import { createProviders, isInvolved, ProviderUnavailable, testEntry } from './providers/index.js';
import { createLaravelClient } from './tools/laravel.js';
import { buildTools } from './tools/definitions.js';
import { runTurn, summarize } from './agent.js';
import { Context, Settings } from './prompt/index.js';
import { describeError } from './log.js';

const Entry = z.object({
  kind: z.enum(['gemini', 'groq', 'openai', 'compatible']),
  model: z.string().min(1).max(120),
  role: z.enum(['primary', 'fallback', 'strong']),
  baseUrl: z.url().max(300).optional(),
  apiKey: z.string().max(2000).optional(),
  timeoutMs: z.number().int().min(1000).max(60000).optional(),
});
const Ai = z.object({
  geminiApiKey: z.string().max(2000).optional(),
  groqApiKey: z.string().max(2000).optional(),
  route: z.array(Entry).max(12).optional(),
  instructions: z.string().max(2000).optional(),
}).optional();

const TurnBody = z.object({
  ai: Ai,
  envelope: z.unknown(),
  restaurant_name: z.string().max(120),
  history: z.array(z.object({ role: z.enum(['guest', 'assistant']), text: z.string().max(2000) })).max(30).default([]),
  message: z.string().min(1).max(1000),
  settings: Settings.prefault({}),
  context: Context.prefault({}),
  stream: z.boolean().default(false),
});

const SummarizeBody = z.object({
  ai: Ai,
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

function within<T>(ms: number, work: (signal: AbortSignal) => Promise<T>, gone = new AbortController()): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, rej) => {
    timer = setTimeout(() => { rej(new ProviderUnavailable('turn timed out', 'upstream')); gone.abort(); }, ms);
  });
  return Promise.race([work(gone.signal), late]).finally(() => clearTimeout(timer));
}

/** The error body Laravel gets: the reason goes to the owner's error list, with keys removed. */
function failure(err: unknown) {
  console.error(`turn failed: ${describeError(err)}`);
  if (err instanceof ProviderUnavailable) return { status: 503, body: { error: 'unavailable', kind: err.kind, detail: describeError(err.detail ?? err.message).slice(0, 280) } };
  if (err instanceof z.ZodError || err instanceof SyntaxError) return { status: 422, body: { error: 'invalid' } };
  return { status: 500, body: { error: 'internal' } };
}

export function createApp(env: NodeJS.ProcessEnv = process.env) {
  const config = loadConfig(env);
  const replay = new ReplayCache();
  const callTool = createLaravelClient({ baseUrl: config.laravelUrl, secret: config.internalSecret, timeoutMs: config.toolTimeoutMs });

  return createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0] ?? '/';
    if (req.method === 'GET' && path === '/health') return send(res, 200, { status: 'ok', provider: config.provider });
    if (req.method !== 'POST' || !['/internal/ai/turn', '/internal/ai/summarize', '/internal/ai/status', '/internal/ai/test'].includes(path)) return send(res, 404, { error: 'not_found' });

    let raw: string;
    try { raw = await readBody(req); } catch { return send(res, 413, { error: 'invalid' }); }

    const verdict = verifyRequest(req.headers, 'POST', path, raw, config.internalSecret, replay);
    if (!verdict.ok) {
      console.error(`turn refused: ${verdict.reason} (check AI_INTERNAL_SECRET matches in backend/.env and docker/.env)`);
      return send(res, 401, { error: 'unauthorized' });
    }

    try {
      if (path === '/internal/ai/status') return send(res, 200, describeConfig(config));
      if (path === '/internal/ai/test') return send(res, 200, await testEntry(config, Entry.parse(JSON.parse(raw))));
      if (path === '/internal/ai/summarize') {
        const part = SummarizeBody.parse(JSON.parse(raw));
        return send(res, 200, await within(config.turnTimeoutMs, () => summarize(createProviders(withOverrides(config, part.ai), false, part.ai?.route), part.previous, part.messages, config.callTimeoutMs)));
      }
      const body = TurnBody.parse(JSON.parse(raw));
      const envelope = parseEnvelope(body.envelope);
      const providers = createProviders(withOverrides(config, body.ai), isInvolved(body.message), body.ai?.route);
      const input = { restaurantName: body.restaurant_name, history: body.history, message: body.message, settings: body.settings, context: body.context, platform: body.ai?.instructions };
      // Laravel closing the connection means the guest left or cancelled: stop paying for the answer.
      const gone = new AbortController();
      res.on('close', () => { if (!res.writableEnded) gone.abort(); });
      const run = (onText?: (delta: string) => void, onTool?: (name: string) => void) =>
        within(config.turnTimeoutMs, (signal) => runTurn(providers, buildTools(envelope, callTool), input, { callTimeoutMs: config.callTimeoutMs, onText, onTool, signal }), gone);

      if (!body.stream) return send(res, 200, await run());

      // One JSON object per line: pieces of text, then "done" or "error".
      res.writeHead(200, { 'content-type': 'application/x-ndjson', 'x-accel-buffering': 'no' });
      const line = (data: object) => { if (!res.destroyed) res.write(`${JSON.stringify(data)}\n`); };
      try {
        const out = await run((delta) => line({ t: 'delta', text: delta }), (name) => line({ t: 'tool', name }));
        line({ t: 'done', ...out });
      } catch (err) {
        line({ t: 'error', ...failure(err).body });
      }
      return res.end();
    } catch (err) {
      const { status, body } = failure(err);
      return send(res, status, body);
    }
  });
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const config = loadConfig();
  createApp().listen(config.port, '0.0.0.0', () => console.log(`ai-service listening on ${config.port} (${config.provider})`));
}
