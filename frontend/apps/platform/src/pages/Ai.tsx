import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Button, Field, Select, Switch } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, useAction, useLoad } from "../kit";

type Kind = "gemini" | "groq" | "openai" | "compatible";
type Role = "primary" | "fallback" | "strong";
interface Model { id: number; name: string; kind: Kind; model: string; base_url: string | null; role: Role; priority: number; timeout_ms: number | null; enabled: boolean }
interface Key { id: number; hint: string | null; updated_at: string }
interface Usage { provider: string; model: string; calls: number; failures: number; latency_ms: number; tokens: number }
interface Service { provider: Kind; fallback: Kind | null; models: Record<"gemini" | "groq", string>; free: Record<"gemini" | "groq", string[]>; allowPaid: boolean; keys: Record<"gemini" | "groq", boolean> }
interface Data { models: Model[]; keys: Record<Kind, Key | null>; enabled: boolean; instructions: string; service: Service | null; usage: Usage[]; vault_ready: boolean }

const KINDS: { value: Kind; label: string }[] = [
  { value: "gemini", label: "Google Gemini" }, { value: "groq", label: "Groq" }, { value: "openai", label: "OpenAI" }, { value: "compatible", label: "Self-hosted (OpenAI compatible)" },
];
const ROLES: { value: Role; label: string }[] = [{ value: "primary", label: "Primary" }, { value: "fallback", label: "Fallback" }, { value: "strong", label: "Stronger model" }];
const EMPTY = { id: 0, name: "", kind: "gemini" as Kind, model: "", base_url: "", role: "primary" as Role, priority: "1", timeout: "", enabled: true };

/** The model registry, provider keys, instructions for every restaurant and how the models are doing. */
export function Ai() {
  const [data, reload] = useLoad<Data>("/platform/ai");
  const [form, setForm] = useState(EMPTY);
  const [keys, setKeys] = useState<Partial<Record<Kind, string>>>({});
  const [general, setGeneral] = useState({ enabled: true, instructions: "" });
  const save = useAction();
  const other = useAction();
  useEffect(() => { if (data) setGeneral({ enabled: data.enabled, instructions: data.instructions }); }, [data]);
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;

  const service = data.service;
  const free = service && !service.allowPaid && (form.kind === "gemini" || form.kind === "groq") ? service.free[form.kind] : null;
  const act = (path: string, method: string, done: string, body?: unknown) => other.run(async () => { await api(path, { method, body }); await reload(); }, done);
  const test = (m: Model) => other.run(async () => {
    const r = await api<{ data: { ok: boolean; latencyMs?: number; error?: string } }>(`/platform/ai/models/${m.id}/test`, { method: "POST" });
    if (!r.data.ok) throw new Error(r.data.error ?? tr("The test failed."));
  }, tr("The model answered."));

  return (
    <>
      <PageHeader title={tr("AI management")} subtitle={tr("Which models answer guests, in what order, and how they are doing.")} />
      {!service && <p role="alert" className="mb-4 rounded-lg border border-line bg-warning/10 p-3 text-sm">{tr("The AI service is not reachable. Models cannot be tested until it runs.")}</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={tr("Models")}>
          {data.models.length === 0 ? (
            <Empty icon="box">{service ? `${tr("No models registered, so the server settings are used")}: ${service.models[service.provider as "gemini" | "groq"]}` : tr("No models registered, so the server settings are used")}</Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {data.models.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold">{m.name} {!m.enabled && <span className="text-muted">({tr("Off")})</span>}</span>
                    <span className="block truncate text-xs text-muted">{tr(ROLES.find((r) => r.value === m.role)!.label)} {m.priority} · {m.kind} · {m.model}{m.base_url ? ` · ${m.base_url}` : ""}</span>
                  </span>
                  <span className="flex gap-2">
                    <Button size="sm" variant="outline" disabled={!service} onClick={() => void test(m)}>{tr("Test")}</Button>
                    <Button size="sm" variant="outline" onClick={() => setForm({ ...m, base_url: m.base_url ?? "", priority: String(m.priority), timeout: m.timeout_ms ? String(m.timeout_ms / 1000) : "" })}>{tr("Edit")}</Button>
                    <Button size="sm" variant="outline" onClick={() => void act(`/platform/ai/models/${m.id}`, "DELETE", tr("Model removed"))}>{tr("Remove")}</Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={form.id ? tr("Edit model") : tr("Add a model")}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void save.run(async () => {
            await api(form.id ? `/platform/ai/models/${form.id}` : "/platform/ai/models", { method: form.id ? "PUT" : "POST", body: {
              name: form.name, kind: form.kind, model: form.model, base_url: form.base_url || null, role: form.role,
              priority: Number(form.priority) || 1, timeout_ms: form.timeout ? Math.round(Number(form.timeout) * 1000) : null, enabled: form.enabled,
            } });
            setForm(EMPTY);
            await reload();
          }, tr("Settings saved")); }}>
            <Field label={tr("Name")} required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Select label={tr("Provider")} value={form.kind} onChange={(v) => setForm({ ...form, kind: v as Kind, model: "" })} options={KINDS.map((k) => ({ value: k.value, label: tr(k.label) }))} />
            {free ? (
              <Select label={tr("Model")} value={form.model} onChange={(v) => setForm({ ...form, model: v })} options={[{ value: "", label: tr("Choose a model") }, ...free.map((m) => ({ value: m, label: m }))]} />
            ) : (
              <Field label={tr("Model")} required maxLength={120} value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} />
            )}
            {form.kind === "compatible" && <Field label={tr("Server address")} required type="url" maxLength={300} placeholder="http://server:8000/v1" value={form.base_url} onChange={(e) => setForm({ ...form, base_url: e.target.value })} />}
            <Select label={tr("Role")} value={form.role} onChange={(v) => setForm({ ...form, role: v as Role })} options={ROLES.map((r) => ({ value: r.value, label: tr(r.label) }))} />
            <Field label={tr("Order (1 is first)")} inputMode="numeric" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} />
            <Field label={tr("Time limit in seconds (optional)")} inputMode="decimal" value={form.timeout} onChange={(e) => setForm({ ...form, timeout: e.target.value })} />
            <div className="flex items-center justify-between text-sm"><span>{tr("Enabled")}</span><Switch label={tr("Enabled")} checked={form.enabled} onChange={(v) => setForm({ ...form, enabled: v })} /></div>
            <div className="flex gap-2">
              <Button type="submit" loading={save.busy} disabled={!form.name || !form.model}>{form.id ? tr("Save") : tr("Add")}</Button>
              {form.id !== 0 && <Button type="button" variant="outline" onClick={() => setForm(EMPTY)}>{tr("Cancel")}</Button>}
            </div>
          </form>
        </Panel>

        <Panel title={tr("Provider keys")}>
          {!data.vault_ready && <p className="mb-3 rounded-lg border border-line bg-warning/10 p-3 text-xs">{tr("PLATFORM_CREDENTIALS_KEY is not set on the server, so secrets cannot be stored yet.")}</p>}
          {KINDS.map((k) => {
            const saved = data.keys[k.value];
            return (
              <form key={k.value} className="grid gap-2 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0" onSubmit={(e) => { e.preventDefault(); void act(`/platform/ai/keys/${k.value}`, "PUT", tr("Credential saved"), { value: keys[k.value] }).then(() => setKeys((all) => ({ ...all, [k.value]: "" }))); }}>
                <Field label={`${tr(k.label)} · ${tr("API key")}`} type="password" autoComplete="off" value={keys[k.value] ?? ""} onChange={(e) => setKeys({ ...keys, [k.value]: e.target.value })}
                  hint={saved ? `${tr("Saved")} •••• ${saved.hint ?? ""} · ${saved.updated_at}` : (k.value === "gemini" || k.value === "groq") && service?.keys[k.value] ? tr("A key from the server environment is used.") : tr("Not set")} />
                <div className="flex gap-2">
                  <Button type="submit" size="sm" disabled={!data.vault_ready || !keys[k.value]}>{saved ? tr("Replace") : tr("Save")}</Button>
                  {saved && <Button type="button" size="sm" variant="outline" onClick={() => void act(`/platform/ai/keys/${k.value}`, "DELETE", tr("Credential removed"))}>{tr("Remove")}</Button>}
                </div>
              </form>
            );
          })}
        </Panel>

        <Panel title={tr("For every restaurant")}>
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void act("/platform/ai/settings", "PUT", tr("Settings saved"), { enabled: general.enabled, instructions: general.instructions || null }); }}>
            <div className="flex items-center justify-between text-sm"><span>{tr("AI waiter switched on")}</span><Switch label={tr("AI waiter switched on")} checked={general.enabled} onChange={(v) => setGeneral({ ...general, enabled: v })} /></div>
            <label className="grid gap-1 text-sm">{tr("Instructions for every restaurant")}
              <textarea className="min-h-28 rounded-lg border border-line bg-surface p-3" maxLength={2000} value={general.instructions} onChange={(e) => setGeneral({ ...general, instructions: e.target.value })} />
            </label>
            <p className="text-xs text-muted">{tr("They never override the safety rules. Each restaurant adds its own in its dashboard.")}</p>
            <Button type="submit" loading={other.busy}>{tr("Save settings")}</Button>
          </form>
        </Panel>

        <Panel title={tr("Last 30 days")} className="xl:col-span-2" flush>
          {data.usage.length === 0 ? <Empty icon="chart">{tr("No AI calls yet.")}</Empty> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted"><tr>{["Model", "Calls", "Failed", "Average time", "Tokens"].map((h) => <th key={h} className="px-4 py-2 font-medium">{tr(h)}</th>)}</tr></thead>
                <tbody className="divide-y divide-line tabular-nums">
                  {data.usage.map((u) => (
                    <tr key={`${u.provider}/${u.model}`}><td className="px-4 py-2">{u.provider} · {u.model}</td><td className="px-4 py-2">{u.calls}</td><td className="px-4 py-2">{u.failures}</td><td className="px-4 py-2">{(u.latency_ms / 1000).toFixed(1)} s</td><td className="px-4 py-2">{u.tokens}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
