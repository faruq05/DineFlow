import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Button, Field, Select } from "@dineflow/ui";
import { api } from "../api";
import { PageHeader, Panel, useAction, useLoad } from "../kit";
import { SecretSlot, type SavedSecret } from "../SecretSlot";

type Provider = "gemini" | "groq";
interface Service { provider: Provider; fallback: Provider | null; models: Record<Provider, string>; strongModel: string | null; free: Record<Provider, string[]>; allowPaid: boolean; keys: Record<Provider, boolean> }
interface Data {
  settings: { ai_provider: string; ai_fallback: string; ai_gemini_model: string; ai_groq_model: string; ai_strong_model: string };
  keys: Record<Provider, SavedSecret | null>;
  service: Service | null;
  vault_ready: boolean;
  production: boolean;
}

const PROVIDERS: { id: Provider; label: string }[] = [{ id: "gemini", label: "Google Gemini" }, { id: "groq", label: "Groq" }];
const nameOf = (id: string | null) => PROVIDERS.find((p) => p.id === id)?.label ?? tr("None");

/** AI providers, models, the default and the fallback. An empty choice keeps what the server's environment says. */
export function Ai() {
  const [data, reload] = useLoad<Data>("/platform/ai");
  const [form, setForm] = useState<Data["settings"] | null>(null);
  const save = useAction();
  useEffect(() => { if (data) setForm(data.settings); }, [data]);
  if (!data || !form) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;

  const service = data.service;
  const main = (form.ai_provider || service?.provider || "gemini") as Provider;
  const fromServer = (value: string) => ({ value: "", label: `${tr("Server default")}: ${value}` });
  // With paid models off only the free list can be chosen; with them on, any model name can be typed.
  const model = (key: "ai_gemini_model" | "ai_groq_model" | "ai_strong_model", provider: Provider, label: string, standard: string) =>
    service && !service.allowPaid ? (
      <Select label={label} value={form[key]} onChange={(v) => setForm({ ...form, [key]: v })}
        options={[fromServer(standard), ...service.free[provider].map((m) => ({ value: m, label: m }))]} />
    ) : (
      <Field label={label} maxLength={80} placeholder={standard} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    );

  return (
    <>
      <PageHeader title={tr("AI management")} subtitle={tr("Which AI provider and model answer guests, and what takes over when it fails.")} />
      {!service && <p role="alert" className="mb-4 rounded-lg border border-line bg-warning/10 p-3 text-sm">{tr("The AI service is not reachable. Keys can be saved, but providers and models cannot be changed until it runs.")}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={tr("Providers and models")}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save.run(async () => {
            await api("/platform/ai", { method: "PUT", body: Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v || null])) });
            await reload();
          }, tr("Settings saved")); }}>
            <Select label={tr("Default provider")} value={form.ai_provider} onChange={(v) => setForm({ ...form, ai_provider: v, ai_strong_model: "" })}
              options={[fromServer(nameOf(service?.provider ?? null)), ...PROVIDERS.map((p) => ({ value: p.id, label: p.label }))]} />
            <Select label={tr("Fallback provider")} value={form.ai_fallback} onChange={(v) => setForm({ ...form, ai_fallback: v })}
              options={[fromServer(nameOf(service?.fallback ?? null)), { value: "none", label: tr("No fallback") }, ...PROVIDERS.filter((p) => p.id !== main).map((p) => ({ value: p.id, label: p.label }))]} />
            {model("ai_gemini_model", "gemini", tr("Gemini model"), service?.models.gemini ?? "")}
            {model("ai_groq_model", "groq", tr("Groq model"), service?.models.groq ?? "")}
            {model("ai_strong_model", main, tr("Stronger model for involved questions"), service?.strongModel ?? tr("None"))}
            {service && !service.allowPaid && <p className="text-xs text-muted">{tr("Only free models are listed because paid models are switched off on the server.")}</p>}
            <Button type="submit" loading={save.busy} disabled={!service}>{tr("Save settings")}</Button>
          </form>
        </Panel>

        <Panel title={tr("Provider keys")}>
          {!data.vault_ready && <p className="mb-3 rounded-lg border border-line bg-warning/10 p-3 text-xs">{tr("PLATFORM_CREDENTIALS_KEY is not set on the server, so secrets cannot be stored yet.")}</p>}
          {PROVIDERS.map((p) => (
            <div key={p.id}>
              <SecretSlot provider={p.id} name="api_key" label={`${p.label} · ${tr("API key")}`} saved={data.keys[p.id]} vaultReady={data.vault_ready} isTest={!data.production} onChange={reload} />
              <p className="mb-2 mt-1 text-xs text-muted">{data.keys[p.id] ? tr("The saved key is used.") : service?.keys[p.id] ? tr("A key from the server environment is used.") : tr("No key yet.")}</p>
            </div>
          ))}
        </Panel>
      </div>
    </>
  );
}
