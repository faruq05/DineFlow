// One interface, two real providers. No mock provider exists. Another provider is used only
// when the operator named it in AI_FALLBACK_PROVIDER, and never a paid model unless allowed.
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatGroq } from '@langchain/groq';
import { ChatOpenAI } from '@langchain/openai';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { assertModelAllowed, type AiConfig, type Kind, type ProviderName, type RouteEntry } from '../config/env.js';
import { describeError } from '../log.js';

export interface AiProvider {
  name: Kind;
  model: string;
  /** Set by the platform registry; otherwise the service's own limit applies. */
  timeoutMs?: number;
  chat: BaseChatModel;
  /** True when this one only answers because the main provider could not. */
  fallback?: boolean;
}

export class ProviderUnavailable extends Error {
  constructor(message: string, public readonly kind: 'no_key' | 'quota' | 'upstream', public readonly detail?: string) {
    super(message);
  }
}

function build(config: AiConfig, name: ProviderName, model: string): AiProvider {
  const apiKey = name === 'gemini' ? config.geminiApiKey : config.groqApiKey;
  if (!apiKey) throw new ProviderUnavailable(`${name === 'gemini' ? 'GEMINI' : 'GROQ'}_API_KEY is not set`, 'no_key');
  assertModelAllowed(config, name, model);
  const options = { apiKey, model, temperature: 0.2, maxRetries: 0 };
  return { name, model, chat: name === 'gemini' ? new ChatGoogleGenerativeAI(options) : new ChatGroq(options) };
}

// A paid service stays blocked unless the environment allows it. A server of your own costs nothing per call.
function buildEntry(config: AiConfig, e: RouteEntry): AiProvider {
  const own = e.kind === 'compatible' && !/(^|\.)(openai\.com|groq\.com|googleapis\.com)$/i.test(hostOf(e.baseUrl));
  const apiKey = e.apiKey ?? (e.kind === 'gemini' ? config.geminiApiKey : e.kind === 'groq' ? config.groqApiKey : undefined);
  if (!apiKey && !own) throw new ProviderUnavailable(`no API key saved for ${e.kind}`, 'no_key');
  if (e.kind === 'gemini' || e.kind === 'groq') assertModelAllowed(config, e.kind, e.model);
  else if (!own && !config.allowPaid) throw new Error(`${e.kind} model "${e.model}" costs money. Set AI_ALLOW_PAID=true to use it.`);
  if (e.kind === 'compatible' && !e.baseUrl) throw new Error(`compatible model "${e.model}" has no base URL`);
  const options = { model: e.model, temperature: 0.2, maxRetries: 0 };
  const chat = e.kind === 'gemini' ? new ChatGoogleGenerativeAI({ ...options, apiKey: apiKey! })
    : e.kind === 'groq' ? new ChatGroq({ ...options, apiKey: apiKey! })
    // Many self-hosted servers want no key, but the client insists on a value.
    : new ChatOpenAI({ ...options, apiKey: apiKey ?? 'not-needed', ...(e.kind === 'compatible' ? { configuration: { baseURL: e.baseUrl } } : {}) });
  return { name: e.kind, model: e.model, chat, timeoutMs: e.timeoutMs };
}

function hostOf(url?: string): string {
  try {
    return new URL(url ?? '').hostname;
  } catch {
    return '';
  }
}

const modelOf = (config: AiConfig, name: ProviderName) => (name === 'gemini' ? config.geminiModel : config.groqModel);

export function createProvider(config: AiConfig): AiProvider {
  return build(config, config.provider, modelOf(config, config.provider));
}

/** The models to try for one turn, best first. Only the main one has to work. */
export function createProviders(config: AiConfig, involved = false, route: RouteEntry[] = []): AiProvider[] {
  if (route.length > 0) return routed(config, route, involved);
  const main = createProvider(config);
  const list: AiProvider[] = [];
  const optional = (make: () => AiProvider) => {
    try {
      list.push(make());
    } catch (err) {
      console.error(`optional model skipped: ${describeError(err)}`);
    }
  };
  const strong = config.strongModel;
  if (involved && strong && strong !== main.model) optional(() => build(config, config.provider, strong));
  list.push(main);
  const other = config.fallbackProvider;
  if (other) optional(() => ({ ...build(config, other, modelOf(config, other)), fallback: true }));
  return list;
}

/** The registry's order: the stronger model first for involved messages, then primaries, then fallbacks. */
function routed(config: AiConfig, route: RouteEntry[], involved: boolean): AiProvider[] {
  const of = (role: RouteEntry['role']) => route.filter((e) => e.role === role);
  const list: AiProvider[] = [];
  for (const e of [...(involved ? of('strong') : []), ...of('primary'), ...of('fallback')]) {
    try {
      list.push(e.role === 'fallback' ? { ...buildEntry(config, e), fallback: true } : buildEntry(config, e));
    } catch (err) {
      console.error(`model skipped: ${describeError(err)}`);
    }
  }
  if (list.length === 0) throw new ProviderUnavailable('no model in the registry can be used', 'no_key');
  return list;
}

/** One small call to prove a registry entry works. */
export async function testEntry(config: AiConfig, entry: RouteEntry): Promise<{ ok: boolean; latencyMs: number; reply?: string; error?: string }> {
  const started = Date.now();
  try {
    const { chat } = buildEntry(config, entry);
    const reply = await chat.invoke('Reply with the single word OK.', { signal: AbortSignal.timeout(entry.timeoutMs ?? config.callTimeoutMs) });
    const text = typeof reply.content === 'string' ? reply.content : JSON.stringify(reply.content);
    return { ok: true, latencyMs: Date.now() - started, reply: text.slice(0, 80) };
  } catch (err) {
    return { ok: false, latencyMs: Date.now() - started, error: describeError(err).slice(0, 280) };
  }
}

/** A message worth the stronger model: long, a comparison, several questions or a group to feed. */
export function isInvolved(message: string): boolean {
  return message.length > 140
    || (message.match(/[?？]/g)?.length ?? 0) > 1
    || /\b(compare|difference|better|versus|vs\.?|budget|allerg|for \d+ (people|persons|of us)|\d+ jon)\b|তুলনা|বাজেট|অ্যালার্জি|\d+ জন/i.test(message);
}

export const isQuota = (text: string) => /429|quota|rate.?limit|RESOURCE_EXHAUSTED/i.test(text);

// A model that just said "quota" is left alone for a minute when there is another to use.
const REST_MS = 60_000;
const resting = new Map<string, number>();
export const rest = (p: AiProvider, now = Date.now()) => void resting.set(`${p.name}/${p.model}`, now + REST_MS);
export const isResting = (p: AiProvider, now = Date.now()) => (resting.get(`${p.name}/${p.model}`) ?? 0) > now;

/** Maps a provider error to a typed failure so Laravel can show an honest message. */
export function classifyError(err: unknown): ProviderUnavailable {
  const text = err instanceof Error ? err.message : String(err);
  // The guest sees a plain message; the real cause goes to the container log (keys redacted).
  console.error(`provider error: ${describeError(err)}`);
  if (isQuota(text)) return new ProviderUnavailable('free quota used up', 'quota', text);
  return new ProviderUnavailable('the AI provider did not answer', 'upstream', text);
}
