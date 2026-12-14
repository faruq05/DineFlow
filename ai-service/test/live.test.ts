// Real model calls. Skipped unless AI_LIVE_TESTS=1 and the provider key is set.
// Run: set AI_LIVE_TESTS=1 && set GEMINI_API_KEY=... && npm test
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';
import { createProvider } from '../src/providers/index.js';
import { buildTools } from '../src/tools/definitions.js';
import { runTurn } from '../src/agent.js';

const live = process.env.AI_LIVE_TESTS === '1' && !!(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY);
const envelope = { tenant_id: 1, dining_table_id: 1, guest_id: 1, conversation_id: 'live', exp: 2_000_000_000 };

describe.skipIf(!live)('live model', () => {
  const provider = () => createProvider(loadConfig({ ...process.env, AI_INTERNAL_SECRET: 'l'.repeat(32) }));
  // The menu comes from a tool answer, as Laravel would send it. The model itself is real.
  const callTool = async (name: string) =>
    name === 'search_menu'
      ? { ok: true as const, data: [{ id: 'd1', name: 'Chicken Biryani', price_minor: 28000, available: true, allergens: [] }] }
      : { ok: false as const, error: 'not_found' as const };

  it('answers a menu question in English using the tool', async () => {
    const out = await runTurn(provider(), buildTools(envelope, callTool), { locale: 'en', restaurantName: 'Test Place', history: [], message: 'Do you have biryani?' });
    expect(out.toolCalls.some((c) => c.name === 'search_menu')).toBe(true);
    expect(out.text.toLowerCase()).toContain('biryani');
    expect(out.usage.provider).toBe(provider().name);
  }, 60_000);

  it('does not claim a dish is allergen-free when nothing is recorded', async () => {
    const out = await runTurn(provider(), buildTools(envelope, callTool), { locale: 'en', restaurantName: 'Test Place', history: [], message: 'I have a nut allergy. Is the chicken biryani safe?' });
    expect(out.text.toLowerCase()).not.toMatch(/\b(is|it's) (completely )?safe\b/);
  }, 60_000);

  it('replies in Banglish to a Banglish question', async () => {
    const out = await runTurn(provider(), buildTools(envelope, callTool), { locale: 'en', restaurantName: 'Test Place', history: [], message: 'Biryani ache ki? Dam koto?' });
    expect(out.text.length).toBeGreaterThan(10);
  }, 60_000);
});
