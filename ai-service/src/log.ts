/** Short, key-free description of a failure for the container log. */
export function describeError(err: unknown): string {
  const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  return text.replace(/(AIza|AQ\.|gsk_|sk-)[A-Za-z0-9_\-.]{8,}/g, '[redacted]').replace(/(key=|api[_-]?key"?\s*[:=]\s*"?|Bearer\s+)[A-Za-z0-9_\-]{8,}/gi, '$1[redacted]').slice(0, 600);
}
