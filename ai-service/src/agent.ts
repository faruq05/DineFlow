// One turn of the waiter. The model may call tools (max 5 rounds). It never computes prices, taxes or
// availability and never writes a cart itself: those stay in Laravel.
import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type AIMessageChunk, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import type { AiProvider } from './providers/index.js';
import { classifyError, isQuota, isResting, rest } from './providers/index.js';
import { buildPrompt, SUMMARY_PROMPT, type Context, type Settings } from './prompt/index.js';

export const MAX_TOOL_ROUNDS = 5;
// A free-tier call sometimes stalls for 15 s or more while the next one answers in under a second.
export const CALL_TIMEOUT_MS = 7000;
// With another model to hand over to, waiting that long is wasted: a healthy call starts in 1 to 2 s.
export const HANDOVER_TIMEOUT_MS = 4000;

export interface RunOptions {
  /** How long a model call may stay silent: before its first piece, and between pieces. */
  callTimeoutMs?: number;
  /** Set to stream: called with each piece of text as the model writes it. */
  onText?: (delta: string) => void;
  /** Called after each tool has run, so what it did can be shown before the model speaks again. */
  onTool?: (name: string) => void;
  /** Aborted when nobody is waiting for the answer any more. */
  signal?: AbortSignal;
}

export interface Timing { providerMs: number; modelCalls: number; timeouts: number; fallback: boolean }

interface Candidate { provider: AiProvider; model: Pick<AiProvider['chat'], 'invoke' | 'stream'> }

/** Rejects as soon as the signal does, whether or not the client library listens to it. */
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new Error('aborted'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop));
  });
}

/** Gemini writes replies as lists of parts, which Groq refuses: give it plain text and the tool calls. */
function messagesFor(provider: AiProvider, messages: BaseMessage[]): BaseMessage[] {
  if (provider.name === 'gemini') return messages;
  return messages.map((m, i): BaseMessage => {
    // Smaller fallback models lose rules in a long prompt, so the ones they break are repeated at its end.
    if (i === 0 && m instanceof SystemMessage) return new SystemMessage(`${m.text}\n\n${SHORT_REMINDER}`);
    return m instanceof AIMessage && typeof m.content !== 'string'
      ? new AIMessage({ content: contentText(m), tool_calls: m.tool_calls })
      : m;
  });
}

export const SHORT_REMINDER = [
  '# Before you answer',
  '- One or two friendly, complete sentences of plain text. No lists, bullets, numbering or markdown.',
  '- State only what the menu data records; when something is not recorded, say so and offer to ask staff.',
].join('\n');

/**
 * One model call. A stalled or failing model hands over to the next one; with only one, a stall is
 * tried once more. Once text has reached the guest nothing is retried: it would be said twice.
 */
async function ask(candidates: Candidate[], state: { at: number }, messages: BaseMessage[], timing: Timing, options: RunOptions): Promise<{ reply: AIMessage; used: AiProvider }> {
  const patient = options.callTimeoutMs ?? CALL_TIMEOUT_MS;
  for (let i = state.at; ; i++) {
    const { provider, model } = candidates[i]!;
    const last = i === candidates.length - 1;
    const own = provider.timeoutMs ?? patient;
    const limit = last ? own : Math.min(own, provider.timeoutMs ?? HANDOVER_TIMEOUT_MS);
    if (!last && isResting(provider)) continue;
    const tries = candidates.length === 1 ? 2 : 1;
    const input = messagesFor(provider, messages);
    for (let attempt = 1; attempt <= tries; attempt++) {
      const stall = new AbortController();
      let timer = setTimeout(() => stall.abort(), limit);
      const signal = options.signal ? AbortSignal.any([stall.signal, options.signal]) : stall.signal;
      const started = Date.now();
      let spoke = false;
      timing.modelCalls++;
      try {
        let reply: AIMessage;
        if (!options.onText) {
          reply = (await abortable(model.invoke(input, { signal }), signal)) as AIMessage;
        } else {
          const stream = await abortable(model.stream(input, { signal }), signal);
          const chunks = stream[Symbol.asyncIterator]();
          let all: AIMessageChunk | undefined;
          for (;;) {
            const next = await abortable(chunks.next(), signal);
            if (next.done) break;
            clearTimeout(timer);
            timer = setTimeout(() => stall.abort(), limit);
            const chunk = next.value as AIMessageChunk;
            all = all ? all.concat(chunk) : chunk;
            const text = contentText(chunk);
            if (text) {
              spoke = true;
              options.onText(text);
            }
          }
          if (!all) throw new Error('empty reply');
          reply = all;
        }
        state.at = i;
        if (provider.fallback) timing.fallback = true;
        return { reply, used: provider };
      } catch (err) {
        if (spoke || options.signal?.aborted) throw err;
        const quota = isQuota(err instanceof Error ? err.message : String(err));
        if (quota) rest(provider);
        if (stall.signal.aborted) {
          timing.timeouts++;
          console.error(`${provider.model} was silent for ${limit} ms`);
          if (attempt < tries) continue;
        }
        if (last) throw err;
        console.error(`handing over from ${provider.model}`);
        break;
      } finally {
        clearTimeout(timer);
        timing.providerMs += Date.now() - started;
      }
    }
  }
}

export interface TurnInput {
  /** DineFlow's own instructions for every restaurant. */
  platform?: string;
  restaurantName: string;
  history: { role: 'guest' | 'assistant'; text: string }[];
  message: string;
  settings: Settings;
  context: Context;
}

/** What one tool call did, for monitoring and the owner's playground. */
export interface ToolCallRecord { name: string; ok: boolean; args: string; result: string }
/** `estimated` is set when the provider sent no token counts and the numbers come from the text length. */
export interface Usage { provider: string; model: string; inputTokens: number; outputTokens: number; estimated?: boolean }
export interface TurnOutput { text: string; toolCalls: ToolCallRecord[]; usage: Usage; timing: Timing }

const clip = (s: string) => (s.length > 600 ? `${s.slice(0, 600)}…` : s);

export async function runTurn(providers: AiProvider | AiProvider[], tools: StructuredToolInterface[], input: TurnInput, options: RunOptions = {}): Promise<TurnOutput> {
  const list = Array.isArray(providers) ? providers : [providers];
  const candidates: Candidate[] = list.map((provider) => ({ provider, model: (provider.chat.bindTools?.(tools) ?? provider.chat) as Candidate['model'] }));
  const messages: BaseMessage[] = [
    new SystemMessage(buildPrompt(input.restaurantName, input.settings, input.context, input.platform)),
    ...input.history.map((h) => (h.role === 'guest' ? new HumanMessage(h.text) : new AIMessage(h.text))),
    new HumanMessage(input.message),
  ];
  const toolCalls: ToolCallRecord[] = [];
  const usage: Usage = { provider: list[0]!.name, model: list[0]!.model, inputTokens: 0, outputTokens: 0 };
  const timing: Timing = { providerMs: 0, modelCalls: 0, timeouts: 0, fallback: false };
  const state = { at: 0 };
  let said = '';
  let streamed = '';
  let newRound = false;
  // Text from a later round starts on a new line, so two sentences never run together.
  const onText = options.onText && ((delta: string) => {
    const piece = newRound && streamed ? `\n${delta}` : delta;
    newRound = false;
    streamed += piece;
    options.onText!(piece);
  });

  try {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      newRound = true;
      const sent = [...messages];
      const { reply, used } = await ask(candidates, state, messages, timing, { ...options, onText });
      usage.provider = used.name;
      usage.model = used.model;
      const counted = tokensFor(reply, sent, used.name);
      usage.inputTokens += counted.inputTokens;
      usage.outputTokens += counted.outputTokens;
      if (counted.estimated) usage.estimated = true;
      messages.push(reply);
      // Some models answer and call a tool at once, then say nothing more: keep what was said.
      said = contentText(reply).trim() || said;

      const calls = reply.tool_calls ?? [];
      if (calls.length === 0) return { text: onText ? streamed.trim() : said, toolCalls, usage, timing };
      if (round === MAX_TOOL_ROUNDS) break;

      let applied = 0;
      for (const call of calls) {
        const t = tools.find((x) => x.name === call.name);
        let out = JSON.stringify({ ok: false, error: 'invalid' });
        let ok = false;
        if (t && !options.signal?.aborted) {
          try {
            out = String(await t.invoke(call.args));
            ok = JSON.parse(out).ok === true;
          } catch {
            /* arguments the schema refuses: the model is told "invalid" */
          }
        }
        toolCalls.push({ name: call.name, ok, args: clip(JSON.stringify(call.args)), result: clip(out) });
        options.onTool?.(call.name);
        messages.push(new ToolMessage({ content: out, tool_call_id: call.id ?? call.name }));
        if (call.name === 'change_cart' && ok && out.includes('"applied"')) applied++;
      }
      // The app itself tells the guest what changed, so asking the model to say it again only costs
      // time. A question in the same message still gets its answer.
      if (applied === calls.length && !input.message.includes('?')) return { text: onText ? streamed.trim() : said, toolCalls, usage, timing };
    }
  } catch (err) {
    throw classifyError(err);
  }
  throw classifyError(new Error('too many tool rounds'));
}

export async function summarize(providers: AiProvider | AiProvider[], previous: string, messages: TurnInput['history'], callTimeoutMs = CALL_TIMEOUT_MS): Promise<{ text: string; usage: Usage }> {
  const list = Array.isArray(providers) ? providers : [providers];
  try {
    const sent: BaseMessage[] = [
      new SystemMessage(SUMMARY_PROMPT),
      new HumanMessage(JSON.stringify({ previous_summary: previous, messages })),
    ];
    const { reply, used } = await ask(list.map((provider) => ({ provider, model: provider.chat })), { at: 0 }, sent, { providerMs: 0, modelCalls: 0, timeouts: 0, fallback: false }, { callTimeoutMs });
    const counted = tokensFor(reply, sent, used.name);
    return {
      text: contentText(reply).trim(),
      usage: { provider: used.name, model: used.model, inputTokens: counted.inputTokens, outputTokens: counted.outputTokens, ...(counted.estimated ? { estimated: true } : {}) },
    };
  } catch (err) {
    throw classifyError(err);
  }
}

/** Roughly four characters to a token: a fair guess for English, Bangla and Banglish alike. */
const CHARS_PER_TOKEN = 4;
const approxTokens = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);

/**
 * Groq streams replies without token counts. Estimate them from the text, so the usage counter
 * is never zero for a Groq turn, and mark the numbers as an estimate.
 */
function tokensFor(reply: AIMessage, sent: BaseMessage[], provider: string): { inputTokens: number; outputTokens: number; estimated: boolean } {
  const meta = reply.usage_metadata;
  if (meta && (meta.input_tokens || meta.output_tokens)) {
    return { inputTokens: meta.input_tokens ?? 0, outputTokens: meta.output_tokens ?? 0, estimated: false };
  }
  if (provider === 'gemini') return { inputTokens: 0, outputTokens: 0, estimated: false };
  const sentText = sent.map((m) => (typeof m.content === 'string' ? m.content : JSON.stringify(m.content))).join('\n');
  return {
    inputTokens: approxTokens(sentText),
    outputTokens: approxTokens(contentText(reply) + JSON.stringify(reply.tool_calls ?? [])),
    estimated: true,
  };
}

function contentText(m: AIMessage): string {
  if (typeof m.content === 'string') return m.content;
  return m.content.map((p) => ('text' in p && typeof p.text === 'string' ? p.text : '')).join('');
}
