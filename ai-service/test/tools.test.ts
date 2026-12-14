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
    const add = tools.find((t) => t.name === 'add_to_cart')!;
    await add.invoke({ item_id: 'd1', qty: 1, guest_confirmed: true, choices: [{ option_id: 'size', choice_ids: ['large'] }] });
    expect(sent).toEqual({ item_id: 'd1', qty: 1, guest_confirmed: true, choices: { size: ['large'] } });
  });
});

describe('failure log', () => {
  it('hides a bare provider key', () => {
    const line = describeError(new Error('API key not valid: AQ.Ab8RN6-fake_key.123'));
    expect(line).toContain('API key not valid');
    expect(line).not.toContain('Ab8RN6');
  });
});
