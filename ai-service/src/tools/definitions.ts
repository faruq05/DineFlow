// Read-only tools for Phase A. The model can look things up; it cannot write anything.
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import type { Envelope } from '../auth/envelope.js';
import type { ToolResult } from './laravel.js';

export type CallTool = (name: string, args: unknown, envelope: Envelope) => Promise<ToolResult>;

export const toolSchemas = {
  search_menu: z.object({
    query: z.string().max(120).describe('Dish name, ingredient, category or craving, in any language'),
    max_price_minor: z.number().int().positive().optional().describe('Upper price limit in minor units'),
    tags: z.array(z.string().max(30)).max(5).optional().describe('Dietary tags such as vegetarian or halal'),
  }),
  get_dish_details: z.object({ item_id: z.string().min(1).max(40) }),
  get_restaurant_allergens: z.object({ item_id: z.string().min(1).max(40).optional() }),
} as const;

const descriptions: Record<keyof typeof toolSchemas, string> = {
  search_menu: "Search this restaurant's available dishes. Returns at most 8 results with server prices.",
  get_dish_details: 'Details of one dish: description, options, price, availability. Missing fields are null: say "not recorded".',
  get_restaurant_allergens: 'Recorded allergens for a dish, or the restaurant list. An empty list means "not recorded", never "none".',
};

export function buildTools(envelope: Envelope, callTool: CallTool) {
  return (Object.keys(toolSchemas) as (keyof typeof toolSchemas)[]).map((name) =>
    tool(
      async (args: unknown) => JSON.stringify(await callTool(name, args, envelope)),
      { name, description: descriptions[name], schema: toolSchemas[name] },
    ),
  );
}
