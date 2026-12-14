// Read-only tools for Phase A. The model can look things up; it cannot write anything.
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
  add_to_cart: z.object({
    item_id: z.string().min(1).max(40),
    qty: z.number().int().min(1).max(20),
    // A list, not a map: Gemini rejects the schema a map produces.
    choices: z.array(z.object({ option_id: z.string().max(40), choice_ids: z.array(z.string().max(40)).max(10) })).max(10).optional()
      .describe('Chosen choice ids for each option, using the ids get_dish_details lists'),
    guest_confirmed: z.boolean().describe('true only if the guest asked for this dish in their latest message or said yes to your suggestion'),
  }),
} as const;

const descriptions: Record<keyof typeof toolSchemas, string> = {
  search_menu: "Search this restaurant's available dishes. Returns at most 8 results with server prices.",
  get_dish_details: 'Details of one dish: description, options, price, availability. Missing fields are null: say "not recorded".',
  get_restaurant_allergens: 'Recorded allergens for a dish, or the restaurant list. An empty list means "not recorded", never "none".',
  show_items: 'Show up to 4 dishes to the guest as cards with photo, server price and an add button. Use ids from search_menu only.',
  add_to_cart: "Add a dish to this guest's own cart. Only when the guest clearly asked for it or said yes to your suggestion. Required options must be chosen first.",
};

type Choice = { option_id: string; choice_ids: string[] };

// Laravel takes choices as { option id: choice ids }.
function toLaravelArgs(args: unknown): unknown {
  const { choices, ...rest } = args as { choices?: Choice[] };
  return choices ? { ...rest, choices: Object.fromEntries(choices.map((c) => [c.option_id, c.choice_ids])) } : rest;
}

export function buildTools(envelope: Envelope, callTool: CallTool) {
  return (Object.keys(toolSchemas) as (keyof typeof toolSchemas)[]).map((name) =>
    tool(
      async (args: unknown) => JSON.stringify(await callTool(name, toLaravelArgs(args), envelope)),
      { name, description: descriptions[name], schema: toolSchemas[name] },
    ),
  );
}
