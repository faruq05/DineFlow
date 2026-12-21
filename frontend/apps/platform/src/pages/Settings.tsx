import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Button, Field, Select } from "@dineflow/ui";
import { api } from "../api";
import { PageHeader, Panel, fromMinor, toMinor, useAction, useLoad } from "../kit";

interface Credential { id: number; provider: string; name: string; hint: string | null; is_test: boolean; is_active: boolean; updated_by: string | null; updated_at: string }
interface Data { settings: Record<string, string>; credentials: Credential[]; vault_ready: boolean; production: boolean }

/** Platform settings and provider credentials. Secrets are encrypted on the server and never shown again. */
export function Settings() {
  const [data, reload] = useLoad<Data>("/platform/settings");
  const [form, setForm] = useState({ company_name: "", payment_provider: "mock", sms: "", ai: "" });
  const [secret, setSecret] = useState({ provider: "sslcommerz", name: "", value: "", is_test: true });
  const save = useAction();
  const add = useAction();
  useEffect(() => {
    if (data) setForm({ company_name: data.settings.company_name ?? "", payment_provider: data.settings.payment_provider ?? "mock", sms: fromMinor(data.settings.unit_cost_sms_minor ? Number(data.settings.unit_cost_sms_minor) : null), ai: fromMinor(data.settings.unit_cost_ai_1k_tokens_minor ? Number(data.settings.unit_cost_ai_1k_tokens_minor) : null) });
  }, [data]);
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;

  return (
    <>
      <PageHeader title={tr("Platform settings")} subtitle={tr("Company details, the payment provider, unit costs and provider credentials.")} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={tr("Settings")}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save.run(async () => {
            await api("/platform/settings", { method: "PATCH", body: { company_name: form.company_name, payment_provider: form.payment_provider, unit_cost_sms_minor: form.sms ? toMinor(form.sms) : null, unit_cost_ai_1k_tokens_minor: form.ai ? toMinor(form.ai) : null } });
            await reload();
          }, tr("Settings saved")); }}>
            <Field label={tr("Company name on invoices")} maxLength={120} value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} />
            <Select label={tr("Online payment provider")} value={form.payment_provider} onChange={(v) => setForm({ ...form, payment_provider: v })}
              options={[{ value: "mock", label: tr("Test payments (mock)") }, { value: "sslcommerz", label: "SSLCommerz" }]} />
            <p className="text-xs text-muted">{form.payment_provider === "mock" ? tr("Test payments move no real money, are marked Test, and are left out of cash. They are not allowed in production.") : tr("SSLCommerz is not connected yet: restaurants cannot pay online until it is.")}</p>
            <Field label={tr("Cost of one SMS")} inputMode="decimal" value={form.sms} onChange={(e) => setForm({ ...form, sms: e.target.value })} />
            <Field label={tr("Cost of 1,000 AI tokens")} inputMode="decimal" value={form.ai} onChange={(e) => setForm({ ...form, ai: e.target.value })} />
            <Button type="submit" loading={save.busy}>{tr("Save settings")}</Button>
          </form>
        </Panel>

        <Panel title={tr("Provider credentials")}>
          {!data.vault_ready && <p className="mb-3 rounded-lg border border-line bg-warning/10 p-3 text-xs">{tr("PLATFORM_CREDENTIALS_KEY is not set on the server, so secrets cannot be stored yet.")}</p>}
          {data.credentials.length === 0 ? <p className="mb-3 text-sm text-muted">{tr("No credentials saved.")}</p> : (
            <ul className="mb-3 divide-y divide-line text-sm">
              {data.credentials.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                  <span>{c.provider} · {c.name}<span className="block text-xs text-muted">{c.hint ? `•••• ${c.hint}` : "••••"} · {c.is_test ? tr("Test") : tr("Live")} · {c.updated_at}</span></span>
                  <Button size="sm" variant="outline" onClick={() => void save.run(async () => { await api(`/platform/credentials/${c.id}`, { method: "DELETE" }); await reload(); }, tr("Credential removed"))}>{tr("Remove")}</Button>
                </li>
              ))}
            </ul>
          )}
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void add.run(async () => {
            await api("/platform/credentials", { method: "POST", body: secret });
            setSecret({ ...secret, name: "", value: "" });
            await reload();
          }, tr("Credential saved")); }}>
            <Field label={tr("Provider")} required maxLength={30} value={secret.provider} onChange={(e) => setSecret({ ...secret, provider: e.target.value })} />
            <Field label={tr("Name")} required maxLength={60} hint={tr("For example store_id or store_password")} value={secret.name} onChange={(e) => setSecret({ ...secret, name: e.target.value })} />
            <Field label={tr("Secret value")} required type="password" autoComplete="off" hint={tr("Encrypted on the server. It cannot be read back.")} value={secret.value} onChange={(e) => setSecret({ ...secret, value: e.target.value })} />
            <Select label={tr("Kind")} value={secret.is_test ? "test" : "live"} onChange={(v) => setSecret({ ...secret, is_test: v === "test" })} options={[{ value: "test", label: tr("Test") }, { value: "live", label: tr("Live (production only)") }]} />
            <Button type="submit" loading={add.busy} disabled={!data.vault_ready || !secret.name || !secret.value}>{tr("Save credential")}</Button>
          </form>
        </Panel>
      </div>
    </>
  );
}
