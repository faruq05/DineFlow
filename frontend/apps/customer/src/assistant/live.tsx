import { getLang, tr } from "@dineflow/i18n";
import type { AssistantBlock, AssistantQuickStart, AssistantReply, AssistantRespondOptions } from "@dineflow/ui";
import type { MenuItem } from "@dineflow/mocks";
import { ApiError, api, apiStream } from "../api";
import { ConfirmCard, ItemsCard } from "./cards";

/**
 * The AI waiter. Every answer comes from the server (`POST /t/{token}/assistant/messages`), which asks a real
 * model through the AI service. Dishes it recommends arrive as ids and are drawn from the menu, so prices,
 * photos and availability are never the model's words. The traditional menu works without any of this.
 */

export const quickStarts: AssistantQuickStart[] = [
  { icon: "leaf", label: tr("Vegetarian picks"), prompt: tr("What vegetarian dishes do you have?") },
  { icon: "flame", label: tr("Something spicy"), prompt: tr("I want something spicy. What do you recommend?") },
  { icon: "coin", label: tr("Under ৳500"), prompt: tr("What can I get for under 500 taka?") },
  { icon: "drink", label: tr("Cold drinks"), prompt: tr("What cold drinks do you have?") },
  { icon: "spark", label: tr("Allergies"), prompt: tr("I have a nut allergy. What should I know?") },
];

export interface ApiMessage { id: number; role: "guest" | "assistant"; text: string; cards: { id: string }[]; action?: { id: string; summary: string } | null }
interface Posted { message: ApiMessage; cart_changed: boolean }
type Decide = (actionId: string, decision: "confirm" | "cancel") => Promise<string>;

/** The guest's tap is what changes the cart; the server says what happened. */
/** Which browser tab's chat this is; the server keeps each apart. */
const chat = (session: string): Record<string, string> => (session ? { "X-Chat-Session": session } : {});

export function decider(token: string, onCartChanged: () => void, session = ""): Decide {
  return async (actionId, decision) => {
    const r = await api<Posted>(`/t/${token}/assistant/actions/${actionId}`, { method: "POST", body: { decision }, headers: chat(session) });
    if (r.cart_changed) onCartChanged();
    return r.message.text;
  };
}

export function blocksFor(m: ApiMessage, onOpenItem: (i: MenuItem) => void, decide?: Decide): AssistantBlock[] {
  const blocks: AssistantBlock[] = [{ type: "text", text: m.text }];
  if (m.cards.length) blocks.push({ type: "custom", node: <ItemsCard title={tr("From the menu")} ids={m.cards.map((c) => c.id)} onOpenItem={onOpenItem} /> });
  const action = m.action;
  if (action && decide) blocks.push({ type: "custom", node: <ConfirmCard key={action.id} onDecide={(d) => decide(action.id, d)} /> });
  return blocks;
}

/** What the guest sees when the assistant cannot answer. The menu and cart keep working. */
export function failureReply(error: unknown, prompt: string): AssistantReply {
  const capped = error instanceof ApiError && error.status === 429;
  const text = capped
    ? tr("The assistant has reached its limit for today. You can still use the menu.")
    : tr("The assistant is not available right now. You can still use the menu.");
  return {
    blocks: [
      { type: "text", text },
      ...(capped ? [] : [{ type: "options" as const, title: tr("Want to try again?"), options: [{ label: tr("Try again"), prompt }] }]),
    ],
  };
}

export function liveRespond(token: string, onOpenItem: (i: MenuItem) => void, onCartChanged: () => void, session = "") {
  return async (prompt: string, { signal, onText }: AssistantRespondOptions = {}): Promise<AssistantReply> => {
    let text = "";
    try {
      const r = await apiStream<Posted>(
        `/t/${token}/assistant/messages`,
        { message: prompt, locale: getLang() },
        (delta) => { text += delta; onText?.(text); },
        signal,
        chat(session),
      );
      if (r.cart_changed) onCartChanged();
      return { blocks: blocksFor(r.message, onOpenItem, decider(token, onCartChanged, session)) };
    } catch (e) {
      // The reply was cut off, but the server may already have changed the cart.
      onCartChanged();
      if (signal?.aborted) return { blocks: [{ type: "text", text: tr("Stopped. Check your cart if you asked for a change.") }] };
      return failureReply(e, prompt);
    }
  };
}

/** Earlier messages of this guest's conversation, so closing and reopening the chat keeps it. */
export function liveHistory(token: string, onOpenItem: (i: MenuItem) => void, onCartChanged: () => void = () => {}, session = "") {
  return async (): Promise<{ ask: string; blocks: AssistantBlock[] }[]> => {
    const { messages } = await api<{ messages: ApiMessage[] }>(`/t/${token}/assistant/messages`, { headers: chat(session) });
    const turns: { ask: string; blocks: AssistantBlock[] }[] = [];
    let pending: string | null = null;
    for (const m of messages) {
      if (m.role === "guest") pending = m.text;
      else {
        const blocks = blocksFor(m, onOpenItem, decider(token, onCartChanged, session));
        // A second reply with no new question (after a tap on Confirm) belongs to the turn above.
        if (pending !== null) { turns.push({ ask: pending, blocks }); pending = null; }
        else turns[turns.length - 1]?.blocks.push(...blocks);
      }
    }
    return turns;
  };
}
