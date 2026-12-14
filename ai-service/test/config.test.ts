import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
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
  const ok = { tenant_id: 1, dining_table_id: 2, guest_id: 3, conversation_id: 'c1', exp: 2_000_000_000 };
  it('parses a valid envelope', () => expect(parseEnvelope(ok, 1_900_000_000).guest_id).toBe(3));
  it('rejects an expired envelope', () => expect(() => parseEnvelope(ok, 2_000_000_001)).toThrow(/expired/));
  it('rejects a missing field', () => expect(() => parseEnvelope({ ...ok, guest_id: undefined }, 1)).toThrow());
});
