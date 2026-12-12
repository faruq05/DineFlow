import type { AssistantBlock, AssistantQuickStart, AssistantReply } from "@dineflow/ui";
import { orderFlow, type MenuItem, type OrderStatus } from "@dineflow/mocks";
import { ActionsCard, CartCard, FiltersCard, ItemsCard } from "./cards";
import { respond, summarize, type Block, type Tag } from "./engine";

export const quickStarts: AssistantQuickStart[] = [
  { icon: "leaf", label: "Vegetarian picks", prompt: "vegetarian" },
  { icon: "flame", label: "Something spicy", prompt: "spicy" },
  { icon: "coin", label: "Under ৳500", prompt: "anything under 500" },
  { icon: "drink", label: "Cold drinks", prompt: "drinks" },
  { icon: "cart", label: "Show my cart", prompt: "my cart" },
  { icon: "clock", label: "Order status", prompt: "where is my order" },
];

interface Ctx { menu: MenuItem[]; placed: { number: string; status: OrderStatus } | null; onOpenItem: (i: MenuItem) => void; onOpenCart: () => void; onApplyFilters: (t: Tag[]) => void }

/** Adapts the menu engine's domain blocks to the shared assistant's block types. MOCK brain, see engine.ts. */
export function menuReply(prompt: string, ctx: Ctx): AssistantReply {
  const { parsed, blocks } = respond(prompt, ctx.menu);
  return { understood: summarize(parsed), blocks: blocks.map((b) => adapt(b, ctx)) };
}

function adapt(b: Block, { placed, onOpenItem, onOpenCart, onApplyFilters }: Ctx): AssistantBlock {
  switch (b.kind) {
    case "text": return { type: "text", text: b.text };
    case "items": return { type: "custom", node: <ItemsCard title={b.title} ids={b.itemIds} onOpenItem={onOpenItem} /> };
    case "filters": return { type: "custom", node: <FiltersCard tags={b.tags} onApply={onApplyFilters} /> };
    case "cart": return { type: "custom", node: <CartCard onOpenCart={onOpenCart} /> };
    case "actions": return { type: "custom", node: <ActionsCard actions={b.actions} /> };
    case "progress":
      return placed
        ? { type: "steps", title: `Order ${placed.number}`, steps: orderFlow.slice(0, 5), current: Math.max(0, orderFlow.indexOf(placed.status)) }
        : { type: "text", text: "You haven't placed an order yet. Add dishes to your cart and place it when you're ready." };
  }
}
