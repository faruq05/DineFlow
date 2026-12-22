// Banglish set against the real model. Skipped unless AI_LIVE_TESTS=1 and a provider key is set.
// Run: set AI_LIVE_TESTS=1 && set GEMINI_API_KEY=... && npx vitest run test/banglish.test.ts
// BANGLISH_LIMIT=40 runs the first 40 cases (free tiers are rate limited). Cases are shared with Laravel:
// backend/tests/Fixtures/banglish_cases.json.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createProvider } from '../src/providers/index.js';
import { buildTools } from '../src/tools/definitions.js';
import { runTurn } from '../src/agent.js';

type Case = { message: string; language: 'en' | 'banglish' | 'bn'; intent: 'add' | 'remove' | 'hold' | 'none' };

const cases: Case[] = JSON.parse(readFileSync(new URL('../../backend/tests/Fixtures/banglish_cases.json', import.meta.url), 'utf8'));
const live = process.env.AI_LIVE_TESTS === '1' && !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);
const limit = Number(process.env.BANGLISH_LIMIT ?? 40);
const envelope = 'eyJ0IjoxfQ.0123456789abcdef0123456789abcdef';
const BANGLA_SCRIPT = /[\u0980-\u09FF]/;

describe.skipIf(!live)('Banglish set, live model', () => {
  const provider = () => createProvider(loadConfig({ ...process.env, AI_INTERNAL_SECRET: 'b'.repeat(32) }));
  const callTool = async (name: string) =>
    name === 'search_menu'
      ? { ok: true as const, data: [
          { id: 'd1', name: 'Chicken Biryani', price_minor: 28000, available: true, allergens: [] },
          { id: 'd2', name: 'Cha (Tea)', price_minor: 3000, available: true, allergens: [] },
          { id: 'd3', name: 'Mango Lassi', price_minor: 12000, available: true, allergens: [] },
        ] }
      : name === 'get_my_cart'
        ? { ok: true as const, data: [] }
        : { ok: true as const, data: { ok: true } };

  it.each(cases.slice(0, limit).map((c) => [c.message, c] as const))('%s', async (_message, c) => {
    const out = await runTurn(provider(), buildTools(envelope, callTool), { locale: 'en', restaurantName: 'Test Place', history: [], message: c.message });
    const adds = out.toolCalls.filter((t) => t.name === 'change_cart' && String(t.args).includes('"add"'));
    if (c.intent === 'hold') {
      // A question or a no must never put a dish in the cart by the model's own call.
      expect(adds, 'model added a dish on a hold message').toHaveLength(0);
    }
    if (c.language === 'bn') {
      expect(BANGLA_SCRIPT.test(out.text), 'Bangla message should get a Bangla reply').toBe(true);
    }
    expect(out.text.length).toBeGreaterThan(0);
  }, 90_000);
});
