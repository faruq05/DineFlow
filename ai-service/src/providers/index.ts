// One interface, two real providers. No mock provider exists. Another provider is used only
// when the operator named it in AI_FALLBACK_PROVIDER, and never a paid model unless allowed.
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatGroq } from '@langchain/groq';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { assertModelAllowed, type AiConfig, type ProviderName } from '../config/env.js';
import { describeError } from '../log.js';

export interface AiProvider {
  name: 'gemini' | 'groq';
  model: string;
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

const modelOf = (config: AiConfig, name: ProviderName) => (name === 'gemini' ? config.geminiModel : config.groqModel);

export function createProvider(config: AiConfig): AiProvider {
  return build(config, config.provider, modelOf(config, config.provider));
}

/** The models to try for one turn, best first. Only the main one has to work. */
export function createProviders(config: AiConfig, involved = false): AiProvider[] {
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
