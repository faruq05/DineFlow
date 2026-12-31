export type Kind = "demo" | "contact";
export const TOPIC_LABEL: Record<string, string> = { general: "General inquiry", onboarding: "Restaurant onboarding", subscription: "Subscription", partnership: "Partnership", support: "Support request" };
export const TYPE_LABEL: Record<string, string> = { restaurant: "Restaurant", cafe: "Café", "fine-dining": "Fine dining", "fast-casual": "Fast casual", hotel: "Hotel dining", other: "Other" };
export type Values = Record<"name" | "email" | "phone" | "restaurant_name" | "restaurant_type" | "branches" | "preferred_time" | "message" | "topic" | "fax_number", string>;
export const EMPTY: Values = { name: "", email: "", phone: "", restaurant_name: "", restaurant_type: "", branches: "1", preferred_time: "", message: "", topic: "general", fax_number: "" };
const DEMO: (keyof Values)[] = ["name", "restaurant_name", "email", "phone", "restaurant_type", "branches", "preferred_time", "message"];
const CONTACT: (keyof Values)[] = ["topic", "name", "restaurant_name", "email", "phone", "message"];
export const fieldsOf = (kind: Kind) => (kind === "demo" ? DEMO : CONTACT);

/** The same rules as the server, so mistakes show while typing. Returns the message for a wrong field. */
export function check(kind: Kind, field: keyof Values, value: string): string {
  const v = value.trim();
  const demo = kind === "demo";
  switch (field) {
    case "name": return v ? "" : "Please enter your name.";
    case "email": return !v ? "Please enter your email address." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "This does not look like an email address.";
    case "phone": return !v ? (demo ? "Please enter a phone number." : "") : /^\+?[0-9][0-9 ()-]{5,30}$/.test(v) ? "" : "Use digits, spaces and an optional + at the start.";
    case "restaurant_name": return demo && !v ? "Please enter your restaurant's name." : "";
    case "restaurant_type": return demo && !v ? "Please choose a type." : "";
    case "branches": return demo && !(/^\d+$/.test(v) && +v >= 1 && +v <= 1000) ? "Enter a number from 1 to 1000." : "";
    case "message": return !demo && v.length < 10 ? "Please write at least 10 characters." : "";
    default: return "";
  }
}
export function body(kind: Kind, v: Values): Record<string, unknown> {
  const out: Record<string, unknown> = { kind };
  for (const f of fieldsOf(kind)) if (v[f].trim()) out[f] = f === "branches" ? Number(v[f]) : v[f].trim();
  if (v.fax_number) out.fax_number = v.fax_number;
  return out;
}
