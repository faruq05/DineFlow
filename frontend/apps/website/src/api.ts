import { useEffect, useState } from "react";

export type Interval = "month" | "quarter" | "year";
export interface Plan { name: string; description: string | null; features: string[]; prices: Partial<Record<Interval, number>>; limits: Record<string, number | null> }
export interface Site {
  plans: Plan[]; currency: string; catalog: { limits: Record<string, string>; features: Record<string, string> };
  contact: { email: string | null; phone: string | null; address: string | null; hours: string | null };
  portals: { restaurant: string; platform: string };
}

let cached: Promise<Site> | null = null;
function loadSite(): Promise<Site> {
  cached ??= fetch("/api/v1/site", { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12_000) })
    .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return ((await r.json()) as { data: Site }).data; })
    .catch((e: unknown) => { cached = null; throw e; });
  return cached;
}

/** Plans, contact details and sign-in addresses, as set in DineFlow's platform admin. */
export function useSite(): { site: Site | null; failed: boolean; retry: () => void } {
  const [site, setSite] = useState<Site | null>(null);
  const [failed, setFailed] = useState(false);
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    loadSite().then((s) => { if (live) setSite(s); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [n]);
  return { site, failed, retry: () => setN((x) => x + 1) };
}

/** On a phone testing over Wi-Fi, "localhost" in a sign-in address means this computer, not the phone. */
export function portalUrl(address: string, host: string): string {
  const u = new URL(address);
  if (u.hostname === "localhost" && host && host !== "localhost") u.hostname = host;
  return u.toString();
}

export type Fields = Record<string, string>;
export class FormProblem extends Error {
  constructor(message: string, readonly fields: Fields = {}) { super(message); }
}

/** Sends a contact message or demo request. Resolves only when the server has stored it. */
export async function sendInquiry(body: Record<string, unknown>, key: string): Promise<{ reference: string }> {
  let res: Response;
  try {
    res = await fetch("/api/v1/site/inquiries", {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "Idempotency-Key": key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new FormProblem("We could not reach DineFlow. Check your connection and try again. Nothing you typed is lost.");
  }
  const data = (await res.json().catch(() => null)) as { data?: { reference: string }; message?: string; errors?: Record<string, string[]> } | null;
  if (res.ok && data?.data) return data.data;
  if (res.status === 422) throw new FormProblem("Please check the marked fields.", Object.fromEntries(Object.entries(data?.errors ?? {}).map(([k, v]) => [k, v[0] ?? ""])));
  if (res.status === 429) throw new FormProblem("That is several messages in a short time. Please wait a minute and try again.");
  if (res.status === 409) throw new FormProblem(data?.message ?? "This form was already sent.");
  throw new FormProblem("Something went wrong on our side, so your message was not sent. Please try again.");
}
