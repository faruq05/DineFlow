// One turn of the waiter. The model may call read-only tools (max 5 rounds). It never
// computes prices, taxes or availability: those come from Laravel's tool results.
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import type { AiProvider } from './providers/index.js';
import { classifyError } from './providers/index.js';

export const MAX_TOOL_ROUNDS = 5;

export interface TurnInput {
  locale: string;
  restaurantName: string;
  history: { role: 'guest' | 'assistant'; text: string }[];
  message: string;
}

export interface TurnOutput {
  text: string;
  toolCalls: { name: string; ok: boolean }[];
  usage: { provider: string; model: string; inputTokens: number; outputTokens: number };
}

export function systemPrompt(i: Pick<TurnInput, 'locale' | 'restaurantName'>): string {
  return [
    `You are the waiter assistant for ${i.restaurantName}. You help a guest at a table understand the menu.`,
    'Reply in the language the guest writes in: English, Bangla, or Banglish (Bangla in Latin letters). Keep dish names as the restaurant wrote them.',
    'Facts about dishes, prices, availability and allergens come only from your tools. Never invent them and never calculate totals or taxes.',
    'If a tool returns no data or an error, say so plainly. An empty allergen list means "not recorded", never "none". Never promise an allergy is safe: point the guest to staff.',
    'You can only look things up in this phase. You cannot add to the cart or place orders: tell the guest to use the menu buttons.',
    `Guest locale hint: ${i.locale}.`,
  ].join('\n');
}

export async function runTurn(provider: AiProvider, tools: StructuredToolInterface[], input: TurnInput): Promise<TurnOutput> {
  const model = provider.chat.bindTools?.(tools) ?? provider.chat;
  const messages: BaseMessage[] = [
    new SystemMessage(systemPrompt(input)),
    ...input.history.slice(-10).map((h) => (h.role === 'guest' ? new HumanMessage(h.text) : new AIMessage(h.text))),
    new HumanMessage(input.message),
  ];
  const toolCalls: TurnOutput['toolCalls'] = [];
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const reply = (await model.invoke(messages)) as AIMessage;
      inputTokens += reply.usage_metadata?.input_tokens ?? 0;
      outputTokens += reply.usage_metadata?.output_tokens ?? 0;
      messages.push(reply);

      const calls = reply.tool_calls ?? [];
      if (calls.length === 0) {
        return { text: contentText(reply), toolCalls, usage: { provider: provider.name, model: provider.model, inputTokens, outputTokens } };
      }
      if (round === MAX_TOOL_ROUNDS) break;

      for (const call of calls) {
        const t = tools.find((x) => x.name === call.name);
        let out: string;
        let ok = false;
        if (!t) out = JSON.stringify({ ok: false, error: 'invalid' });
        else {
          try {
            out = String(await t.invoke(call.args));
            ok = JSON.parse(out).ok === true;
          } catch {
            out = JSON.stringify({ ok: false, error: 'invalid' });
          }
        }
        toolCalls.push({ name: call.name, ok });
        messages.push(new ToolMessage({ content: out, tool_call_id: call.id ?? call.name }));
      }
    }
  } catch (err) {
    throw classifyError(err);
  }
  throw classifyError(new Error('too many tool rounds'));
}

function contentText(m: AIMessage): string {
  if (typeof m.content === 'string') return m.content;
  return m.content.map((p) => ('text' in p && typeof p.text === 'string' ? p.text : '')).join('');
}
