// The model can look things up, remember what the guest said and propose cart changes. It writes no cart.
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { Envelope } from '../auth/envelope.js';
import type { ToolResult } from './laravel.js';

export type CallTool = (name: string, args: unknown, envelope: Envelope) => Promise<ToolResult>;

export const toolSchemas = {
  search_menu: z.object({
    query: z.string().max(120).describe('Dish name, ingredient, category or craving, in any language'),
    max_price_minor: z.number().int().min(1).optional().describe('Upper price limit in minor units'),
    tags: z.array(z.string().max(30)).max(5).optional().describe('Dietary tags such as vegetarian or halal'),
  }),
  get_dish_details: z.object({ item_id: z.string().min(1).max(40) }),
  get_restaurant_allergens: z.object({ item_id: z.string().min(1).max(40).optional() }),
  show_items: z.object({
    item_ids: z.array(z.string().min(1).max(40)).min(1).max(4).describe('Ids from search_menu to show the guest as cards'),
  }),
  get_my_cart: z.object({}),
  update_memory: z.object({
    add_likes: z.array(z.string().max(40)).max(5).optional(),
    add_dislikes: z.array(z.string().max(40)).max(5).optional(),
    remove_likes: z.array(z.string().max(40)).max(5).optional(),
    remove_dislikes: z.array(z.string().max(40)).max(5).optional(),
    add_diet: z.array(z.string().max(40)).max(5).optional(),
    add_allergies: z.array(z.string().max(40)).max(5).optional(),
    spice: z.enum(['none', 'mild', 'medium', 'hot']).optional(),
    mood: z.enum(['happy', 'neutral', 'frustrated', 'sad', 'rushed']).optional(),
    rejected_item_ids: z.array(z.string().max(30)).max(8).optional().describe('Ids of dishes the guest turned down'),
    open_question: z.string().max(160).optional().describe('A guest request still unanswered; empty string clears it'),
  }),
  // Lists, not maps: Gemini rejects the schema a map produces.
  propose_cart_change: z.object({
    items: z.array(z.object({
      action: z.enum(['add', 'set_quantity']),
      item_id: z.string().max(40).optional().describe('For add: the dish id'),
      line_id: z.string().max(40).optional().describe('For set_quantity: the cart line id from get_my_cart'),
      qty: z.number().int().min(0).max(20).describe('For set_quantity, the new total; 0 removes the line'),
      choices: z.array(z.object({ option_id: z.string().max(40), choice_ids: z.array(z.string().max(40)).max(10) })).max(10).optional()
        .describe('Chosen choice ids for each option, using the ids get_dish_details lists'),
    })).min(1).max(10),
  }),
} as const;

const descriptions: Record<keyof typeof toolSchemas, string> = {
  search_menu: "Search this restaurant's available dishes. Returns at most 8 results with server prices.",
  get_dish_details: 'Details of one dish: description, options, price, availability. Missing fields are null: say "not recorded".',
  get_restaurant_allergens: 'Recorded allergens for a dish, or the restaurant list. An empty list means "not recorded", never "none".',
  show_items: 'Show up to 4 dishes to the guest as cards with photo, server price and an add button. Use ids from search_menu only.',
  get_my_cart: "This guest's own cart lines with their line ids.",
  update_memory: 'Remember what the guest just told you about their tastes or mood. Only what they actually said.',
  propose_cart_change: 'Ask the guest to confirm a cart change (add, change quantity or remove). It does not change the cart.',
};

type Choice = { option_id: string; choice_ids: string[] };

// Laravel takes choices as { option id: choice ids }.
function toLaravelArgs(args: unknown): unknown {
  const { items, ...rest } = args as { items?: { choices?: Choice[] }[] };
  if (!items) return rest;
  return {
    ...rest,
    items: items.map(({ choices, ...item }) => (choices ? { ...item, choices: Object.fromEntries(choices.map((c) => [c.option_id, c.choice_ids])) } : item)),
  };
}

export function buildTools(envelope: Envelope, callTool: CallTool) {
  return (Object.keys(toolSchemas) as (keyof typeof toolSchemas)[]).map((name) =>
    tool(
      async (args: unknown) => JSON.stringify(await callTool(name, toLaravelArgs(args), envelope)),
      { name, description: descriptions[name], schema: toolSchemas[name] },
    ),
  );
}
