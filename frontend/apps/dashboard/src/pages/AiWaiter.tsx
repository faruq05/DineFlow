import { tr } from "@dineflow/i18n";
/** The owner's control center for the guests' AI waiter: behaviour, instructions, testing and monitoring. */
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, Field, Select, Switch, Tabs, useToast } from "@dineflow/ui";
import { api } from "../api";
import { PageHeader, Panel, Stat, Stats, clock, useAction } from "../kit";
import { Conversations, Playground, Usage, useGet, type UsageData } from "./AiWaiterData";

export interface Settings {
  enabled: boolean; name: string; greeting: string; preset: string; tone: string; length: string; greeting_style: string;
  language: string; empathy: string; recommendations: string; upsell: string; custom_instructions: string;
  announcements: string; policies: string; announcements_bn?: string; policies_bn?: string; popular_top: number; popular_min_orders: number;
}
export interface Config {
  published: Settings; published_version: number | null; draft: Settings | null; defaults: Settings;
  presets: Record<string, Partial<Settings>>; instructions_max: number;
}
interface Version { version: number; published_at: string; published_by: string | null; live: boolean; config: Settings }

const BASE = "/dashboard/assistant";

const PRESETS: { value: string; label: string; hint: string }[] = [
  { value: "friendly", label: "Friendly & welcoming", hint: "Warm, short answers and light suggestions." },
  { value: "professional", label: "Professional & efficient", hint: "Straight to the point, no extra suggestions." },
  { value: "concierge", label: "Premium concierge", hint: "Gracious and attentive." },
  { value: "casual", label: "Casual & energetic", hint: "Cheerful and keen to suggest." },
  { value: "traditional", label: "Traditional hospitality", hint: "Respectful and patient." },
  { value: "custom", label: "Custom", hint: "Your own words decide the personality." },
];

/** Each control changes one instruction the model receives. */
const CONTROLS: { key: keyof Settings; label: string; options: [string, string][] }[] = [
  { key: "tone", label: "Tone", options: [["friendly", "Friendly"], ["professional", "Professional"], ["casual", "Casual"]] },
  { key: "length", label: "Reply length", options: [["concise", "Short (1–2 sentences)"], ["balanced", "Balanced (2–4)"], ["detailed", "Detailed (up to 6)"]] },
  { key: "greeting_style", label: "Greeting", options: [["warm", "Warm"], ["professional", "Formal"], ["casual", "Casual"]] },
  { key: "language", label: "Reply language", options: [["auto", "Same as the guest"], ["restaurant", "Your restaurant's language"]] },
  { key: "empathy", label: "When a guest is upset", options: [["standard", "Acknowledge briefly, then help"], ["high", "Answer the feeling first"]] },
  { key: "recommendations", label: "Recommendations", options: [["conservative", "Only when asked"], ["balanced", "When asked or unsure"], ["proactive", "Offer without being asked"]] },
  { key: "upsell", label: "Extra items", options: [["off", "Never suggest"], ["gentle", "Mention once, gently"], ["active", "Suggest after each choice"]] },
];

export function AiWaiter() {
  const [tab, setTab] = useState("overview");
  const [config, setConfig] = useState<Config | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const { run, busy } = useAction();

  const take = useCallback((c: Config) => { setConfig(c); setForm(c.draft ?? c.published); }, []);
  // Only the newest load may fill the form: a late, older answer would undo what was just typed.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stale = false;
    setError(null);
    api<Config>(`${BASE}/config`).then((c) => { if (!stale) take(c); }, (e: Error) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [attempt, take]);

  if (!config || !form) {
    return (
      <section>
        <PageHeader title="AI Waiter" subtitle="The assistant your guests chat with at the table" />
        <Card className="grid justify-items-start gap-3 p-5 text-sm">
          {error ? <><p role="alert">{error}</p><Button variant="outline" onClick={() => setAttempt((n) => n + 1)}>{tr("Try again")}</Button></> : <p>{tr("One moment…")}</p>}
        </Card>
      </section>
    );
  }

  const base = config.draft ?? config.published;
  const dirty = (Object.keys(form) as (keyof Settings)[]).some((k) => form[k] !== base[k]);
  const set = (patch: Partial<Settings>) => setForm({ ...form, ...patch });
  const saveDraft = () => run(async () => take(await api<Config>(`${BASE}/config/draft`, { method: "PUT", body: form })), "Draft saved");
  const publish = () => run(async () => {
    if (dirty) await api(`${BASE}/config/draft`, { method: "PUT", body: form });
    take(await api<Config>(`${BASE}/config/publish`, { method: "POST" }));
  }, "Published. Guests get these settings now.");
  const discard = () => run(async () => take(await api<Config>(`${BASE}/config/draft`, { method: "DELETE" })), "Draft discarded");
  const editable = tab === "behaviour" || tab === "instructions";

  return (
    <section>
      <PageHeader title="AI Waiter" subtitle="The assistant your guests chat with at the table"
        action={<>
          {(dirty || config.draft) && <Badge tone="warning">{dirty ? tr("Unsaved changes") : tr("Unpublished draft")}</Badge>}
          {(editable || dirty || config.draft) && <>
            {config.draft && <Button variant="ghost" onClick={() => void discard()} disabled={busy}>{tr("Discard draft")}</Button>}
            <Button variant="outline" onClick={() => void saveDraft()} disabled={busy || !dirty || !form.name.trim()}>{tr("Save draft")}</Button>
            <Button onClick={() => void publish()} disabled={busy || (!dirty && !config.draft) || !form.name.trim()}>{tr("Publish")}</Button>
          </>}
        </>} />
      <Tabs wrap label={tr("AI Waiter sections")} value={tab} onChange={setTab}
        items={[
          { id: "overview", label: tr("Overview") }, { id: "behaviour", label: tr("Personality & behaviour") }, { id: "instructions", label: tr("Custom instructions") },
          { id: "memory", label: tr("Context & memory") }, { id: "playground", label: tr("AI Playground") }, { id: "history", label: tr("Conversations") }, { id: "usage", label: tr("Usage") },
        ]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-4">
        {tab === "overview" && <Overview config={config} open={setTab} />}
        {tab === "behaviour" && <Behaviour form={form} set={set} presets={config.presets} saveDraft={saveDraft} dirty={dirty} />}
        {tab === "instructions" && <Instructions form={form} set={set} max={config.instructions_max} version={config.published_version}
          restore={(v) => run(async () => { take(await api<Config>(`${BASE}/config/versions/${v}/restore`, { method: "POST" })); toast(tr("Copied into the draft. Publish to use it.")); })} />}
        {tab === "memory" && <Memory open={setTab} />}
        {tab === "playground" && <Playground dirty={dirty} saveDraft={saveDraft} />}
        {tab === "history" && <Conversations />}
        {tab === "usage" && <Usage />}
      </div>
    </section>
  );
}

function Overview({ config, open }: { config: Config; open: (tab: string) => void }) {
  const { data } = useGet<UsageData>(`${BASE}/usage`);
  const live = config.published;
  return (
    <>
      <Stats>
        <Stat label="Status" value={live.enabled ? tr("On") : tr("Off")} hint={live.name} icon="spark" tone={live.enabled ? "success" : "danger"} />
        <Stat label="Live settings" value={config.published_version ? tr("Version {0}", config.published_version) : tr("Standard")} hint={config.draft ? "A draft is waiting" : "Up to date"} icon="settings" />
        <Stat label="Messages answered today" value={data ? String(data.today.ok) : "–"} hint={data ? tr("{0} failed", data.today.failed) : undefined} icon="orders" />
        <Stat label="Conversations, 30 days" value={data ? String(data.conversations) : "–"} icon="clock" tone="secondary" />
      </Stats>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="How it works">
          <ul className="grid list-disc gap-2 pl-5 text-sm">
            <li>{tr("It answers from your menu. Prices, photos and availability always come from the menu itself.")}</li>
            <li>{tr("It can propose cart changes. Nothing is added until the guest confirms.")}</li>
            <li>{tr("It cannot place orders, take payments or give discounts.")}</li>
            <li>{tr("For allergies it sends the guest to your staff.")}</li>
          </ul>
        </Panel>
        <Panel title="Next steps">
          <div className="grid gap-2">
            <Button variant="outline" onClick={() => open("behaviour")}>{tr("Choose a personality")}</Button>
            <Button variant="outline" onClick={() => open("playground")}>{tr("Test it in the playground")}</Button>
            <Button variant="outline" onClick={() => open("usage")}>{tr("Check usage and errors")}</Button>
          </div>
        </Panel>
      </div>
    </>
  );
}

function Behaviour({ form, set, presets, saveDraft, dirty }: {
  form: Settings; set: (p: Partial<Settings>) => void; presets: Config["presets"]; saveDraft: () => Promise<boolean>; dirty: boolean;
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      <div className="grid gap-4">
        <Card className="grid gap-3 p-5">
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            {tr("Show the AI waiter to guests")}
            <Switch label={tr("Show the AI waiter to guests")} checked={form.enabled} onChange={(enabled) => set({ enabled })} />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tr("Assistant name")} required maxLength={40} value={form.name} onChange={(e) => set({ name: e.target.value })} />
            <Field label={tr("Welcome line in the chat")} maxLength={200} placeholder={tr("Hey there, what are you craving?")} value={form.greeting} onChange={(e) => set({ greeting: e.target.value })} />
          </div>
        </Card>
        <Card className="grid gap-3 p-5">
          <h2 className="text-lg">{tr("Personality")}</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" role="radiogroup" aria-label={tr("Personality")}>
            {PRESETS.map((p) => (
              <button key={p.value} type="button" role="radio" aria-checked={form.preset === p.value} onClick={() => set({ ...presets[p.value], preset: p.value })}
                className={`cursor-pointer rounded-md border p-3 text-left text-sm transition ${form.preset === p.value ? "border-primary bg-primary/10" : "border-line bg-surface hover:border-primary"}`}>
                <span className="block font-semibold">{tr(p.label)}</span>
                <span className="mt-1 block text-xs text-muted">{tr(p.hint)}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card className="grid gap-3 p-5 sm:grid-cols-2">
          <h2 className="text-lg sm:col-span-2">{tr("Behaviour")}</h2>
          {CONTROLS.map((c) => (
            <Select key={c.key} label={tr(c.label)} value={String(form[c.key])} onChange={(v) => set({ [c.key]: v })}
              options={c.options.map(([value, label]) => ({ value, label: tr(label) }))} />
          ))}
        </Card>
      </div>
      <Preview saveDraft={saveDraft} dirty={dirty} form={form} />
    </div>
  );
}

/** One real reply with the draft settings, in a fresh test chat. */
function Preview({ saveDraft, dirty, form }: { saveDraft: () => Promise<boolean>; dirty: boolean; form: Settings }) {
  const [ask, setAsk] = useState("Hello! What do you recommend?");
  const [reply, setReply] = useState<string | null>(null);
  const { run, busy } = useAction();
  const test = () => run(async () => {
    setReply(null);
    if (dirty && !(await saveDraft())) return;
    const chat = await api<{ id: string }>(`${BASE}/playground/conversations`, { method: "POST" });
    const state = await api<{ messages: { role: string; text: string }[] }>(`${BASE}/playground/conversations/${chat.id}/messages`, { method: "POST", body: { message: ask, config: "draft" } });
    setReply(state.messages[state.messages.length - 1]?.text ?? "");
  });
  return (
    <Panel title="Try these settings" className="xl:sticky xl:top-20">
      <div className="grid gap-3 text-sm">
        <Field label={tr("Test message")} maxLength={200} value={ask} onChange={(e) => setAsk(e.target.value)} />
        <Button variant="soft" loading={busy} disabled={!ask.trim() || !form.name.trim()} onClick={() => void test()}>{dirty ? tr("Save draft and try") : tr("Try it")}</Button>
        <div aria-live="polite">{reply !== null && <p className="rounded-lg bg-low p-3"><span className="mb-1 block text-xs font-semibold text-muted">{form.name}</span>{reply}</p>}</div>
        <p className="text-xs text-muted">{tr("Uses the real model and counts toward your playground limit.")}</p>
      </div>
    </Panel>
  );
}

function Instructions({ form, set, max, version, restore }: {
  form: Settings; set: (p: Partial<Settings>) => void; max: number; version: number | null; restore: (v: number) => Promise<boolean>;
}) {
  const { data } = useGet<{ data: Version[] }>(`${BASE}/config/versions`, version);
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      <Card className="grid gap-3 p-5">
        <label htmlFor="ai-instructions" className="text-lg font-semibold">{tr("Custom instructions")}</label>
        <textarea id="ai-instructions" rows={10} maxLength={max} value={form.custom_instructions} onChange={(e) => set({ custom_instructions: e.target.value })}
          placeholder={tr("For example: Mention our fresh juices when someone asks for a drink. Call guests “sir” or “madam”.")}
          className="rounded-md border border-line bg-surface p-3 text-sm focus:border-primary" />
        <p className="text-right text-xs text-muted">{form.custom_instructions.length} / {max}</p>
        <p className="text-xs text-muted">{tr("These change how it talks, not what is true. It will still not invent menu facts, popularity or discounts, promise allergy safety, or change a cart without the guest's confirmation.")}</p>
      </Card>
      <Card className="grid gap-3 p-5">
        <h2 className="text-lg font-semibold">{tr("About the restaurant")}</h2>
        <label className="grid gap-1 text-sm font-medium">{tr("Announcements")}
          <textarea rows={3} maxLength={300} value={form.announcements} onChange={(e) => set({ announcements: e.target.value })} placeholder={tr("For example: Live music every Friday from 8 pm.")}
            className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <label className="grid gap-1 text-sm font-medium">{tr("Policies")}
          <textarea rows={3} maxLength={300} value={form.policies} onChange={(e) => set({ policies: e.target.value })} placeholder={tr("For example: No outside food. Cakes can be ordered a day ahead.")}
            className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr("Dishes shown as popular")} type="number" min={1} max={10} value={String(form.popular_top)} onChange={(e) => set({ popular_top: Number(e.target.value) })} />
          <Field label={tr("Orders needed first (30 days)")} type="number" min={1} max={10000} value={String(form.popular_min_orders)} onChange={(e) => set({ popular_min_orders: Number(e.target.value) })} />
        </div>
        <label className="grid gap-1 text-sm font-medium">{tr("Announcements in Bangla")}
          <textarea rows={3} maxLength={300} value={form.announcements_bn ?? ""} onChange={(e) => set({ announcements_bn: e.target.value })} className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <label className="grid gap-1 text-sm font-medium">{tr("Policies in Bangla")}
          <textarea rows={3} maxLength={300} value={form.policies_bn ?? ""} onChange={(e) => set({ policies_bn: e.target.value })} className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <p className="text-xs text-muted">{tr("These are the only announcements and rules the AI waiter will repeat.")}</p>
      </Card>
      <Panel title="Published versions">
        {!data?.data.length ? <p className="text-sm text-muted">{tr("Nothing published yet. Guests get the standard settings.")}</p> : (
          <ul className="grid gap-3">
            {data.data.map((v) => (
              <li key={v.version} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{tr("Version {0}", v.version)}</span>{" "}{v.live && <Badge tone="success">{tr("Live")}</Badge>}
                  <span className="block truncate text-xs text-muted">{new Date(v.published_at).toLocaleDateString()} {clock(v.published_at)} · {v.published_by ?? tr("Removed user")}</span>
                </span>
                <Button size="sm" variant="outline" onClick={() => void restore(v.version)} aria-label={tr("Restore version {0}", v.version)}>{tr("Restore")}</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Memory({ open }: { open: (tab: string) => void }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Panel title="What it remembers during a visit">
        <ul className="grid list-disc gap-2 pl-5 text-sm">
          <li>{tr("Likes, dislikes, diet, allergies the guest mentions, spice level and mood.")}</li>
          <li>{tr("Dishes already suggested and dishes the guest turned down.")}</li>
          <li>{tr("The latest messages, and a short summary of older ones in a long chat.")}</li>
          <li>{tr("The guest's own cart. Never another guest's.")}</li>
        </ul>
      </Panel>
      <Panel title="How long it keeps it">
        <ul className="grid list-disc gap-2 pl-5 text-sm">
          <li>{tr("A conversation ends after 3 hours without a message. The next one starts fresh.")}</li>
          <li>{tr("Chats and their memory are deleted after 30 days.")}</li>
          <li>{tr("Memory is never shared between guests or restaurants.")}</li>
        </ul>
        <Button className="mt-3" variant="outline" onClick={() => open("playground")}>{tr("See memory live in the playground")}</Button>
      </Panel>
    </div>
  );
}
