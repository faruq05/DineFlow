import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Button, Field, Select } from "@dineflow/ui";
import { api } from "../api";
import { PageHeader, Panel, fromMinor, toMinor, useAction, useLoad } from "../kit";

interface Credential { id: number; provider: string; name: string }
interface Slot { name: string; label: string; filled: boolean; id: number | null; hint: string | null; is_test: boolean | null }
interface Group { provider: string; label: string; fields: Slot[] }
interface Data { settings: Record<string, string>; slots: Group[]; credentials: Credential[]; vault_ready: boolean; production: boolean }

const MESSAGING = [
  ["sms_provider", "SMS provider", [["mock", "Test (nothing is sent)"], ["gateway", "SMS gateway"]]],
  ["whatsapp_provider", "WhatsApp provider", [["mock", "Test (nothing is sent)"], ["cloud_api", "WhatsApp Business"]]],
  ["email_provider", "Email provider", [["mock", "Test (nothing is sent)"], ["server", "This server's mail setup"], ["smtp", "SMTP account saved here"]]],
] as const;
const DEPLOY = [
  ["app_domain", "Guest app domain"], ["dashboard_domain", "Restaurant dashboard domain"], ["platform_domain", "Platform app domain"],
  ["server_address", "Server address"], ["ssl_email", "Email for SSL certificates"],
] as const;
const SMS = [
  ["sms_field_key", "Field name for the API key"], ["sms_field_sender", "Field name for the sender ID"], ["sms_field_to", "Field name for the phone number"],
  ["sms_field_message", "Field name for the message"], ["sms_success_text", "Text the reply must contain (optional)"],
  ["sms_per_phone_per_day", "Codes per phone per day"], ["sms_per_restaurant_per_day", "Codes per restaurant per day"],
] as const;
const SITE = [
  ["site_email", "Public contact email"], ["site_phone", "Public phone number"], ["site_address", "Public office address"], ["site_hours", "Office hours"],
  ["inquiry_email", "Send a copy of website messages to"],
] as const;
const EXTRA = [...SITE.map(([k]) => [k] as const), ...MESSAGING.map(([k]) => [k] as const), ...DEPLOY.map(([k]) => [k] as const), ...SMS.map(([k]) => [k] as const), ["sms_format"] as const];

/** Platform settings and provider credentials. Secrets are encrypted on the server and never shown again. */
export function Settings() {
  const [data, reload] = useLoad<Data>("/platform/settings");
  const [form, setForm] = useState({ company_name: "", payment_provider: "mock", sms: "", ai: "" });
  const [secret, setSecret] = useState({ provider: "sslcommerz", name: "store_id", value: "", is_test: true });
  const [extra, setExtra] = useState<Record<string, string>>({});
  const save = useAction();
  const add = useAction();
  useEffect(() => {
    if (data) setForm({ company_name: data.settings.company_name ?? "", payment_provider: data.settings.payment_provider ?? "mock", sms: fromMinor(data.settings.unit_cost_sms_minor ? Number(data.settings.unit_cost_sms_minor) : null), ai: fromMinor(data.settings.unit_cost_ai_1k_tokens_minor ? Number(data.settings.unit_cost_ai_1k_tokens_minor) : null) });
    if (data) setExtra(Object.fromEntries(EXTRA.map(([key]) => [key, data.settings[key] ?? ""])));
  }, [data]);
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;

  return (
    <>
      <PageHeader title={tr("Platform settings")} subtitle={tr("Company details, the payment provider, unit costs and provider credentials.")} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={tr("Settings")}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save.run(async () => {
            await api("/platform/settings", { method: "PATCH", body: { company_name: form.company_name, payment_provider: form.payment_provider, unit_cost_sms_minor: form.sms ? toMinor(form.sms) : null, unit_cost_ai_1k_tokens_minor: form.ai ? toMinor(form.ai) : null, ...Object.fromEntries(EXTRA.map(([key]) => [key, extra[key] || (key.endsWith("_provider") ? "mock" : key === "sms_format" ? "json" : key.startsWith("sms_field_") ? ({ sms_field_key: "api_key", sms_field_sender: "senderid", sms_field_to: "number", sms_field_message: "message" } as Record<string, string>)[key] : null)])) } });
            await reload();
          }, tr("Settings saved")); }}>
            <Field label={tr("Company name on invoices")} maxLength={120} value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
            <Select label={tr("Online payment provider")} value={form.payment_provider} onChange={(v) => setForm({ ...form, payment_provider: v })}
              options={[{ value: "mock", label: tr("Test payments (mock)") }, { value: "sslcommerz", label: "SSLCommerz" }]} />
            <p className="text-xs text-muted">{form.payment_provider === "mock" ? tr("Test payments move no real money, are marked Test, and are left out of cash. They are not allowed in production.") : tr("SSLCommerz is not connected yet: restaurants cannot pay online until it is.")}</p>
            <Field label={tr("Cost of one SMS")} inputMode="decimal" value={form.sms} onChange={(e) => setForm({ ...form, sms: e.target.value })} />
            <Field label={tr("Cost of 1,000 AI tokens")} inputMode="decimal" value={form.ai} onChange={(e) => setForm({ ...form, ai: e.target.value })} />
            {MESSAGING.map(([key, label, choices]) => (
              <Select key={key} label={tr(label)} value={extra[key] || "mock"} onChange={(v) => setExtra({ ...extra, [key]: v })} options={choices.map(([value, text]) => ({ value, label: tr(text) }))} />
            ))}
            <h3 className="pt-2 text-sm font-semibold">{tr("SMS gateway")}</h3>
            <p className="text-xs text-muted">{tr("Copy these from your SMS seller's documentation. The address and key go in the credential slots. Leave the limits empty to keep the server's.")}</p>
            <Select label={tr("SMS request format")} value={extra.sms_format || "json"} onChange={(v) => setExtra({ ...extra, sms_format: v })} options={[{ value: "json", label: "POST JSON" }, { value: "form", label: "POST form" }, { value: "query", label: "GET" }]} />
            {SMS.map(([key, label]) => (
              <Field key={key} label={tr(label)} inputMode={key.startsWith("sms_per_") ? "numeric" : "text"} maxLength={80} value={extra[key] ?? ""} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })} />
            ))}
            <h3 className="pt-2 text-sm font-semibold">{tr("Public website")}</h3>
            <p className="text-xs text-muted">{tr("Shown on the website's contact page. Anything left empty is not shown.")}</p>
            {SITE.map(([key, label]) => (
              <Field key={key} label={tr(label)} type={key.endsWith("_email") ? "email" : "text"} maxLength={120} value={extra[key] ?? ""} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })} />
            ))}
            <h3 className="pt-2 text-sm font-semibold">{tr("Deployment")}</h3>
            <p className="text-xs text-muted">{tr("Fill these in when you have a server. They are a record; the server itself is configured in its .env file.")}</p>
            {DEPLOY.map(([key, label]) => (
              <Field key={key} label={tr(label)} type={key === "ssl_email" ? "email" : "text"} maxLength={190} value={extra[key] ?? ""} onChange={(e) => setExtra({ ...extra, [key]: e.target.value })} />
            ))}
            <Button type="submit" loading={save.busy}>{tr("Save settings")}</Button>
          </form>
        </Panel>

        <Panel title={tr("Provider credentials")}>
          {!data.vault_ready && <p className="mb-3 rounded-lg border border-line bg-warning/10 p-3 text-xs">{tr("PLATFORM_CREDENTIALS_KEY is not set on the server, so secrets cannot be stored yet.")}</p>}
          <div className="mb-4 grid gap-3 text-sm">
            {data.slots.map((g) => (
              <section key={g.provider}>
                <h3 className="font-semibold">{tr(g.label)}</h3>
                <ul className="divide-y divide-line">
                  {g.fields.map((f) => (
                    <li key={f.name} className="flex items-center justify-between gap-3 py-1.5">
                      <span>{tr(f.label)}<span className="block text-xs text-muted">{!f.filled ? tr("Empty") : `${f.hint ? `•••• ${f.hint}` : "••••"} · ${f.is_test ? tr("Test") : tr("Live")}`}</span></span>
                      {f.filled ? <Button size="sm" variant="outline" onClick={() => void save.run(async () => { await api(`/platform/credentials/${f.id}`, { method: "DELETE" }); await reload(); }, tr("Credential removed"))}>{tr("Remove")}</Button>
                        : <Button size="sm" variant="outline" onClick={() => setSecret({ ...secret, provider: g.provider, name: f.name, value: "" })}>{tr("Fill in")}</Button>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void add.run(async () => {
            await api("/platform/credentials", { method: "POST", body: secret });
            setSecret({ ...secret, value: "" });
            await reload();
          }, tr("Credential saved")); }}>
            <Select label={tr("Provider")} value={secret.provider} onChange={(v) => setSecret({ ...secret, provider: v, name: data.slots.find((g) => g.provider === v)?.fields[0]?.name ?? "" })} options={data.slots.map((g) => ({ value: g.provider, label: tr(g.label) }))} />
            <Select label={tr("Name")} value={secret.name} onChange={(v) => setSecret({ ...secret, name: v })} options={(data.slots.find((g) => g.provider === secret.provider)?.fields ?? []).map((f) => ({ value: f.name, label: tr(f.label) }))} />
            <Field label={tr("Secret value")} required type="password" autoComplete="off" hint={tr("Encrypted on the server. It cannot be read back.")} value={secret.value} onChange={(e) => setSecret({ ...secret, value: e.target.value })} />
            <Select label={tr("Kind")} value={secret.is_test ? "test" : "live"} onChange={(v) => setSecret({ ...secret, is_test: v === "test" })} options={[{ value: "test", label: tr("Test") }, { value: "live", label: tr("Live (production only)") }]} />
            <Button type="submit" loading={add.busy} disabled={!data.vault_ready || !secret.name || !secret.value}>{tr("Save credential")}</Button>
          </form>
        </Panel>
      </div>
    </>
  );
}
