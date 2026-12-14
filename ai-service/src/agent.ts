// One turn of the waiter. The model may call tools (max 5 rounds). It never computes prices, taxes or
// availability and cannot change a cart: those stay in Laravel.
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import type { AiProvider } from './providers/index.js';
import { classifyError } from './providers/index.js';
import { buildPrompt, SUMMARY_PROMPT, type Context, type Settings } from './prompt/index.js';

export const MAX_TOOL_ROUNDS = 5;
// A free-tier call sometimes stalls for 15 s or more while the next one answers in under a second.
export const CALL_TIMEOUT_MS = 9000;

/** One model call, abandoned and tried once more if it stalls. */
async function ask(model: Pick<AiProvider['chat'], 'invoke'>, messages: BaseMessage[], timeoutMs: number): Promise<AIMessage> {
  for (let attempt = 1; ; attempt++) {
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      return (await model.invoke(messages, { signal })) as AIMessage;
    } catch (err) {
      if (attempt > 1 || !signal.aborted) throw err;
      console.error(`model call stalled for ${timeoutMs} ms; trying once more`);
    }
  }
}

export interface TurnInput {
  restaurantName: string;
  history: { role: 'guest' | 'assistant'; text: string }[];
  message: string;
  settings: Settings;
  context: Context;
}

/** What one tool call did, for monitoring and the owner's playground. */
export interface ToolCallRecord { name: string; ok: boolean; args: string; result: string }
export interface Usage { provider: string; model: string; inputTokens: number; outputTokens: number }
export interface TurnOutput { text: string; toolCalls: ToolCallRecord[]; usage: Usage }

const clip = (s: string) => (s.length > 600 ? `${s.slice(0, 600)}…` : s);

export async function runTurn(provider: AiProvider, tools: StructuredToolInterface[], input: TurnInput, callTimeoutMs = CALL_TIMEOUT_MS): Promise<TurnOutput> {
  const model = provider.chat.bindTools?.(tools) ?? provider.chat;
  const messages: BaseMessage[] = [
    new SystemMessage(buildPrompt(input.restaurantName, input.settings, input.context)),
    ...input.history.map((h) => (h.role === 'guest' ? new HumanMessage(h.text) : new AIMessage(h.text))),
    new HumanMessage(input.message),
  ];
  const toolCalls: ToolCallRecord[] = [];
  const usage: Usage = { provider: provider.name, model: provider.model, inputTokens: 0, outputTokens: 0 };
  let said = '';

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const reply = await ask(model, messages, callTimeoutMs);
      usage.inputTokens += reply.usage_metadata?.input_tokens ?? 0;
      usage.outputTokens += reply.usage_metadata?.output_tokens ?? 0;
      messages.push(reply);
      // Some models answer and call a tool at once, then say nothing more: keep what was said.
      said = contentText(reply).trim() || said;

      const calls = reply.tool_calls ?? [];
      if (calls.length === 0) return { text: said, toolCalls, usage };
      if (round === MAX_TOOL_ROUNDS) break;

      for (const call of calls) {
        const t = tools.find((x) => x.name === call.name);
        let out = JSON.stringify({ ok: false, error: 'invalid' });
        let ok = false;
        if (t) {
          try {
            out = String(await t.invoke(call.args));
            ok = JSON.parse(out).ok === true;
          } catch {
            /* arguments the schema refuses: the model is told "invalid" */
          }
        }
        toolCalls.push({ name: call.name, ok, args: clip(JSON.stringify(call.args)), result: clip(out) });
        messages.push(new ToolMessage({ content: out, tool_call_id: call.id ?? call.name }));
      }
    }
  } catch (err) {
    throw classifyError(err);
  }
  throw classifyError(new Error('too many tool rounds'));
}

export async function summarize(provider: AiProvider, previous: string, messages: TurnInput['history']): Promise<{ text: string; usage: Usage }> {
  try {
    const reply = await ask(provider.chat, [
      new SystemMessage(SUMMARY_PROMPT),
      new HumanMessage(JSON.stringify({ previous_summary: previous, messages })),
    ], CALL_TIMEOUT_MS);
    return {
      text: contentText(reply).trim(),
      usage: { provider: provider.name, model: provider.model, inputTokens: reply.usage_metadata?.input_tokens ?? 0, outputTokens: reply.usage_metadata?.output_tokens ?? 0 },
    };
  } catch (err) {
    throw classifyError(err);
  }
}

function contentText(m: AIMessage): string {
  if (typeof m.content === 'string') return m.content;
  return m.content.map((p) => ('text' in p && typeof p.text === 'string' ? p.text : '')).join('');
}
