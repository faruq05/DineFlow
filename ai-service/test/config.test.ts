import { describe, expect, it } from 'vitest';
import { loadConfig, withOverrides, describeConfig } from '../src/config/env.js';
import { parseEnvelope } from '../src/auth/envelope.js';

const base = { AI_INTERNAL_SECRET: 'x'.repeat(32) };

describe('config guard', () => {
  it('defaults to Gemini on a free model with paid use off', () => {
    const c = loadConfig(base);
    expect(c.provider).toBe('gemini');
    expect(c.allowPaid).toBe(false);
  });
  it('refuses a short internal secret', () => {
    expect(() => loadConfig({ AI_INTERNAL_SECRET: 'short' })).toThrow(/32/);
  });
  it('refuses a model that is not on the free list', () => {
    expect(() => loadConfig({ ...base, AI_GEMINI_MODEL: 'gemini-pro-paid' })).toThrow(/free list/);
  });
  it('allows a model outside the free list only with AI_ALLOW_PAID=true', () => {
    expect(loadConfig({ ...base, AI_GEMINI_MODEL: 'gemini-pro-paid', AI_ALLOW_PAID: 'true' }).geminiModel).toBe('gemini-pro-paid');
  });
  it('refuses the shut-down Groq Llama models and the old Gemini 2.5 ids by default', () => {
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'groq', AI_GROQ_MODEL: 'llama-3.1-8b-instant' })).toThrow(/free list/);
    expect(() => loadConfig({ ...base, AI_GEMINI_MODEL: 'gemini-2.5-flash' })).toThrow(/free list/);
  });
  it('uses the current candidates by default', () => {
    expect(loadConfig(base).geminiModel).toBe('gemini-3.5-flash-lite');
    expect(loadConfig({ ...base, AI_PROVIDER: 'groq' }).groqModel).toBe('openai/gpt-oss-20b');
  });
  it('refuses an unknown provider', () => {
    expect(() => loadConfig({ ...base, AI_PROVIDER: 'openai' })).toThrow(/gemini or groq/);
  });
});

describe('envelope', () => {
  it('accepts an opaque signed string', () => expect(parseEnvelope('abc123_-.def456_-ghi789xyz')).toBe('abc123_-.def456_-ghi789xyz'));
  it('rejects an object, a short string and odd characters', () => {
    expect(() => parseEnvelope({ tenant_id: 1 })).toThrow();
    expect(() => parseEnvelope('short')).toThrow();
    expect(() => parseEnvelope('has spaces and ><script> chars 123456')).toThrow();
  });
});

import { describeError } from '../src/log.js';
describe('error logging', () => {
  it('redacts keys from provider errors', () => {
    const out = describeError(new Error('request to https://x/models?key=AIzaSyABCDEFGH12345678 failed'));
    expect(out).not.toContain('AIzaSyABCDEFGH12345678');
    expect(out).toContain('[redacted]');
  });
});

describe('choices from the platform app', () => {
  const base = loadConfig({ AI_INTERNAL_SECRET: 'x'.repeat(32), GEMINI_API_KEY: 'env-gemini', AI_FALLBACK_PROVIDER: 'groq' });

  it('replace the environment only where something was chosen', () => {
    expect(withOverrides(base)).toBe(base);
    const next = withOverrides(base, { provider: 'groq', fallback: 'gemini', groqApiKey: 'saved-groq' });
    expect(next).toMatchObject({ provider: 'groq', fallbackProvider: 'gemini', groqApiKey: 'saved-groq', geminiApiKey: 'env-gemini', groqModel: base.groqModel });
    expect(withOverrides(base, { fallback: 'none' }).fallbackProvider).toBeUndefined();
  });

  it('never switches to a paid model while paid models are off', () => {
    expect(withOverrides(base, { geminiModel: 'some-paid-model', strongModel: 'another' })).toMatchObject({ geminiModel: base.geminiModel, strongModel: undefined });
  });

  it('describes itself without any key', () => {
    expect(JSON.stringify(describeConfig(base))).not.toContain('env-gemini');
    expect(describeConfig(base).keys).toEqual({ gemini: true, groq: false });
  });
});
