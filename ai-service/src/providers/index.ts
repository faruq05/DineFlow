// One interface, two real providers. No mock provider exists, and the service never
// switches provider by itself when a quota runs out.
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatGroq } from '@langchain/groq';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { assertModelAllowed, type AiConfig } from '../config/env.js';
import { describeError } from '../log.js';

export interface AiProvider {
  name: 'gemini' | 'groq';
  model: string;
  chat: BaseChatModel;
}

export class ProviderUnavailable extends Error {
  constructor(message: string, public readonly kind: 'no_key' | 'quota' | 'upstream', public readonly detail?: string) {
    super(message);
  }
}

export function createProvider(config: AiConfig): AiProvider {
  if (config.provider === 'gemini') {
    if (!config.geminiApiKey) throw new ProviderUnavailable('GEMINI_API_KEY is not set', 'no_key');
    assertModelAllowed(config, 'gemini', config.geminiModel);
    return {
      name: 'gemini',
      model: config.geminiModel,
      chat: new ChatGoogleGenerativeAI({ apiKey: config.geminiApiKey, model: config.geminiModel, temperature: 0.2, maxRetries: 0 }),
    };
  }
  if (!config.groqApiKey) throw new ProviderUnavailable('GROQ_API_KEY is not set', 'no_key');
  assertModelAllowed(config, 'groq', config.groqModel);
  return {
    name: 'groq',
    model: config.groqModel,
    chat: new ChatGroq({ apiKey: config.groqApiKey, model: config.groqModel, temperature: 0.2, maxRetries: 0 }),
  };
}

/** Maps a provider error to a typed failure so Laravel can show an honest message. */
export function classifyError(err: unknown): ProviderUnavailable {
  const text = err instanceof Error ? err.message : String(err);
  // The guest sees a plain message; the real cause goes to the container log (keys redacted).
  console.error(`provider error: ${describeError(err)}`);
  if (/429|quota|rate.?limit|RESOURCE_EXHAUSTED/i.test(text)) return new ProviderUnavailable('free quota used up', 'quota', text);
  return new ProviderUnavailable('the AI provider did not answer', 'upstream', text);
}
