// All environment reads happen here. Nothing else in the service reads process.env.

export type ProviderName = 'gemini' | 'groq';

export interface AiConfig {
  provider: ProviderName;
  geminiApiKey?: string;
  groqApiKey?: string;
  geminiModel: string;
  groqModel: string;
  allowPaid: boolean;
  freeModels: Record<ProviderName, string[]>;
  internalSecret: string;
  laravelUrl: string;
  port: number;
  turnTimeoutMs: number;
  toolTimeoutMs: number;
  /** How long one model call may stay silent before it is abandoned. */
  callTimeoutMs: number;
  /** A second provider used when the first stalls, is out of quota or is down. */
  fallbackProvider?: ProviderName;
  /** Optional more capable model of the main provider, used for involved messages only. */
  strongModel?: string;
}

// CANDIDATE free-tier models, not confirmed ones (checked 2026-12-14).
// - Gemini: Google's docs do not list free-tier model IDs; the per-model limits are shown
//   only in AI Studio for the key's project. Confirm there, then set AI_FREE_MODELS_GEMINI.
// - Groq: llama-3.1-8b-instant and llama-3.3-70b-versatile were shut down on 2026-08-16.
//   The models below are current; whether each is on the Free plan must be confirmed in the
//   Groq console limits page.
// A model being reachable through the API does not make it free. Use keys from a project
// with billing off, so a paid-only model fails instead of charging.
const DEFAULT_FREE_MODELS: Record<ProviderName, string[]> = {
  gemini: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  groq: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'],
};

function list(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const provider = (env.AI_PROVIDER ?? 'gemini') as ProviderName;
  if (provider !== 'gemini' && provider !== 'groq') {
    throw new Error(`AI_PROVIDER must be gemini or groq, got "${provider}"`);
  }

  const fallback = (env.AI_FALLBACK_PROVIDER || undefined) as ProviderName | undefined;
  if (fallback && fallback !== 'gemini' && fallback !== 'groq') {
    throw new Error(`AI_FALLBACK_PROVIDER must be gemini or groq, got "${fallback}"`);
  }

  const internalSecret = env.AI_INTERNAL_SECRET ?? '';
  if (internalSecret.length < 32) {
    throw new Error('AI_INTERNAL_SECRET must be at least 32 characters');
  }

  const config: AiConfig = {
    provider,
    geminiApiKey: env.GEMINI_API_KEY || undefined,
    groqApiKey: env.GROQ_API_KEY || undefined,
    geminiModel: env.AI_GEMINI_MODEL ?? 'gemini-3.5-flash-lite',
    groqModel: env.AI_GROQ_MODEL ?? 'openai/gpt-oss-20b',
    allowPaid: env.AI_ALLOW_PAID === 'true',
    freeModels: {
      gemini: list(env.AI_FREE_MODELS_GEMINI, DEFAULT_FREE_MODELS.gemini),
      groq: list(env.AI_FREE_MODELS_GROQ, DEFAULT_FREE_MODELS.groq),
    },
    internalSecret,
    laravelUrl: env.LARAVEL_INTERNAL_URL ?? 'http://app:8000',
    port: Number(env.AI_PORT ?? 3000),
    turnTimeoutMs: Number(env.AI_TURN_TIMEOUT_MS ?? 28000),
    toolTimeoutMs: Number(env.AI_TOOL_TIMEOUT_MS ?? 5000),
    callTimeoutMs: Number(env.AI_CALL_TIMEOUT_MS || 7000),
    fallbackProvider: fallback === provider ? undefined : fallback,
    strongModel: env.AI_STRONG_MODEL || undefined,
  };

  assertModelAllowed(config, provider, provider === 'gemini' ? config.geminiModel : config.groqModel);
  return config;
}

// Refuse paid models unless AI_ALLOW_PAID=true. The fallback provider is held to the same list.
export function assertModelAllowed(config: AiConfig, provider: ProviderName, model: string): void {
  if (config.allowPaid) return;
  if (!config.freeModels[provider].includes(model)) {
    throw new Error(
      `Model "${model}" is not on the free list for ${provider}. Set AI_ALLOW_PAID=true to use it.`,
    );
  }
}

/** What DineFlow staff chose in the platform app, sent by Laravel with a call. Anything absent keeps the environment's value. */
export interface Overrides {
  provider?: ProviderName;
  fallback?: ProviderName | 'none';
  geminiModel?: string;
  groqModel?: string;
  strongModel?: string;
  geminiApiKey?: string;
  groqApiKey?: string;
}

// The free list still applies: a choice that would cost money is ignored unless the environment allows paid models.
export function withOverrides(base: AiConfig, chosen?: Overrides): AiConfig {
  if (!chosen) return base;
  const provider = chosen.provider ?? base.provider;
  const allowed = (p: ProviderName, model?: string) => (model && (base.allowPaid || base.freeModels[p].includes(model)) ? model : undefined);
  const fallback = chosen.fallback === 'none' ? undefined : (chosen.fallback ?? base.fallbackProvider);
  return {
    ...base,
    provider,
    geminiModel: allowed('gemini', chosen.geminiModel) ?? base.geminiModel,
    groqModel: allowed('groq', chosen.groqModel) ?? base.groqModel,
    strongModel: allowed(provider, chosen.strongModel) ?? (provider === base.provider ? base.strongModel : undefined),
    fallbackProvider: fallback === provider ? undefined : fallback,
    geminiApiKey: chosen.geminiApiKey ?? base.geminiApiKey,
    groqApiKey: chosen.groqApiKey ?? base.groqApiKey,
  };
}

/** For the platform page: what this service runs with. Says whether keys exist, never what they are. */
export function describeConfig(c: AiConfig) {
  return {
    provider: c.provider,
    fallback: c.fallbackProvider ?? null,
    models: { gemini: c.geminiModel, groq: c.groqModel },
    strongModel: c.strongModel ?? null,
    free: c.freeModels,
    allowPaid: c.allowPaid,
    keys: { gemini: Boolean(c.geminiApiKey), groq: Boolean(c.groqApiKey) },
  };
}
