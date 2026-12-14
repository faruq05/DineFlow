import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildTools, toolSchemas } from '../src/tools/definitions.js';
import { describeError } from '../src/log.js';

const envelope = { t: 1 } as never;

describe('tool definitions', () => {
  // Gemini answers 400 to the whole request if any tool schema uses one of these.
  it('uses only JSON Schema keywords that Gemini accepts', () => {
    for (const [name, schema] of Object.entries(toolSchemas)) {
      const json = JSON.stringify(z.toJSONSchema(schema));
      expect(json, name).not.toMatch(/"(exclusiveMinimum|exclusiveMaximum|propertyNames)"/);
    }
  });

  it('sends cart choices to Laravel as a map of option id to choice ids', async () => {
    let sent: unknown;
    const tools = buildTools(envelope, async (_name, args) => { sent = args; return { ok: true, data: {} }; });
    const change = tools.find((t) => t.name === 'change_cart')!;
    await change.invoke({ items: [{ action: 'add', item_id: 'd1', qty: 1, choices: [{ option_id: 'size', choice_ids: ['large'] }] }] });
    expect(sent).toEqual({ items: [{ action: 'add', item_id: 'd1', qty: 1, choices: { size: ['large'] } }] });
  });

  it('has one cart tool, and Laravel decides what it does', () => {
    expect(Object.keys(toolSchemas).filter((n) => n.includes('cart'))).toEqual(['get_my_cart', 'change_cart']);
  });
});

describe('failure log', () => {
  it('hides a bare provider key', () => {
    const line = describeError(new Error('API key not valid: AQ.Ab8RN6-fake_key.123'));
    expect(line).toContain('API key not valid');
    expect(line).not.toContain('Ab8RN6');
  });
});
