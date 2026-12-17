// The envelope is an opaque, signed string made by Laravel for one turn. This service cannot read
// or change what it means: it only hands the string back on every tool call. Laravel checks the
// signature and expiry, so the model and this service cannot forge a tenant, table or guest.
export type Envelope = string;

export function parseEnvelope(value: unknown): Envelope {
  if (typeof value !== 'string' || value.length < 20 || value.length > 2000 || !/^[A-Za-z0-9_.-]+$/.test(value)) {
    throw new Error('invalid envelope');
  }
  return value;
}
