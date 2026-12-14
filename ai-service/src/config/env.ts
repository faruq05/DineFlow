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
}

// Models that are on the free tier. Check the providers' current terms before
// changing this list: free-tier limits and data-use rules change.
const DEFAULT_FREE_MODELS: Record<ProviderName, string[]> = {
  gemini: ['gemini-2.5-flash-lite', 'gemini-2.5-flash'],
  groq: ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile'],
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

  const internalSecret = env.AI_INTERNAL_SECRET ?? '';
  if (internalSecret.length < 32) {
    throw new Error('AI_INTERNAL_SECRET must be at least 32 characters');
  }

  const config: AiConfig = {
    provider,
    geminiApiKey: env.GEMINI_API_KEY || undefined,
    groqApiKey: env.GROQ_API_KEY || undefined,
    geminiModel: env.AI_GEMINI_MODEL ?? 'gemini-2.5-flash-lite',
    groqModel: env.AI_GROQ_MODEL ?? 'llama-3.1-8b-instant',
    allowPaid: env.AI_ALLOW_PAID === 'true',
    freeModels: {
      gemini: list(env.AI_FREE_MODELS_GEMINI, DEFAULT_FREE_MODELS.gemini),
      groq: list(env.AI_FREE_MODELS_GROQ, DEFAULT_FREE_MODELS.groq),
    },
    internalSecret,
    laravelUrl: env.LARAVEL_INTERNAL_URL ?? 'http://app:8000',
    port: Number(env.AI_PORT ?? 3000),
    turnTimeoutMs: Number(env.AI_TURN_TIMEOUT_MS ?? 20000),
    toolTimeoutMs: Number(env.AI_TOOL_TIMEOUT_MS ?? 5000),
  };

  assertModelAllowed(config, provider, provider === 'gemini' ? config.geminiModel : config.groqModel);
  return config;
}

// Refuse paid models unless AI_ALLOW_PAID=true. Never switches provider on its own.
export function assertModelAllowed(config: AiConfig, provider: ProviderName, model: string): void {
  if (config.allowPaid) return;
  if (!config.freeModels[provider].includes(model)) {
    throw new Error(
      `Model "${model}" is not on the free list for ${provider}. Set AI_ALLOW_PAID=true to use it.`,
    );
  }
}
