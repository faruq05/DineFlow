// The envelope is created by Laravel for each turn and passed back unchanged on every
// tool call. Node never trusts a tenant or diner id from the model's arguments.
import { z } from 'zod';

export const EnvelopeSchema = z.object({
  tenant_id: z.number().int().positive(),
  dining_table_id: z.number().int().positive(),
  guest_id: z.number().int().positive(),
  conversation_id: z.string().min(1).max(64),
  exp: z.number().int().positive(),
});

export type Envelope = z.infer<typeof EnvelopeSchema>;

export function parseEnvelope(value: unknown, nowSeconds: number = Date.now() / 1000): Envelope {
  const env = EnvelopeSchema.parse(value);
  if (env.exp <= nowSeconds) throw new Error('envelope expired');
  return env;
}
