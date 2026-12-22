import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Badge, Button, Field, Select } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, Pills, dateText, useAction, useCan, useLoad } from "../kit";

type Channel = "sms" | "whatsapp" | "email";
interface Status { provider: string; ready: boolean; is_test: boolean; note: string }
interface Message { id: number; recipient: string; restaurant: string | null; subject: string | null; body: string; status: "sent" | "failed"; error: string | null; is_test: boolean; by: string | null; at: string }
interface Data { channel: Channel; channels: Record<Channel, Status>; messages: Message[]; restaurants: { id: string; name: string }[] }

const NAMES: Record<Channel, string> = { sms: "SMS", whatsapp: "WhatsApp", email: "Email" };

/** Send SMS, WhatsApp and email from DineFlow, and see what was sent. The provider of each is chosen in Settings. */
export function Messaging() {
  const [channel, setChannel] = useState<Channel>("sms");
  const [data, reload] = useLoad<Data>(`/platform/messaging?channel=${channel}`);
  const [form, setForm] = useState({ recipient: "", subject: "", body: "", restaurant_id: "", template: "", language: "en_US" });
  const send = useAction();
  const can = useCan();
  const status = data?.channels[channel];

  return (
    <>
      <PageHeader title={tr("Messaging")} subtitle={tr("SMS, WhatsApp and email sent by DineFlow.")} />
      <div className="mb-4">
        <Pills label={tr("Channel")} value={channel} onChange={(c) => { setChannel(c); setForm({ recipient: "", subject: "", body: "", restaurant_id: "", template: "", language: "en_US" }); }}
          items={(Object.keys(NAMES) as Channel[]).map((c) => ({ value: c, label: tr(NAMES[c]) }))} />
      </div>
      {!data || !status ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 xl:grid-cols-[22rem_1fr]">
          {can("messaging.send") && (
            <Panel title={tr("New message")} action={<Badge tone={status.ready ? (status.is_test ? "warning" : "success") : "danger"}>{status.ready ? (status.is_test ? tr("Test") : tr("Live")) : tr("Not ready")}</Badge>}>
              <p className="mb-3 text-xs text-muted">{tr(status.note)}</p>
              <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void send.run(async () => {
                await api("/platform/messaging", { method: "POST", body: { channel, recipient: form.recipient.trim(), subject: channel === "email" ? form.subject : null, body: form.body || null, restaurant_id: form.restaurant_id || null, template: channel === "whatsapp" && form.template ? form.template : null, language: channel === "whatsapp" && form.template ? form.language : null } });
                setForm({ ...form, recipient: "", body: "", template: "" });
                await reload();
              }, tr("Message recorded")); }}>
                <Select label={tr("Restaurant (optional)")} value={form.restaurant_id} onChange={(v) => setForm({ ...form, restaurant_id: v })}
                  options={[{ value: "", label: tr("None") }, ...data.restaurants.map((r) => ({ value: r.id, label: r.name }))]} />
                <Field label={channel === "email" ? tr("Email address") : tr("Phone number")} required type={channel === "email" ? "email" : "tel"} maxLength={190} value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} />
                {channel === "email" && <Field label={tr("Subject")} required maxLength={160} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />}
                {channel === "whatsapp" && <>
                  <Field label={tr("Approved template name (optional)")} hint={tr("Needed to start a conversation. Free text only arrives within 24 hours of the person writing to you.")} maxLength={512} value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })} />
                  {form.template && <Field label={tr("Template language")} maxLength={5} value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })} />}
                </>}
                <label className="grid gap-1 text-sm font-medium">{tr("Message")}
                  <textarea required={!(channel === "whatsapp" && form.template)} maxLength={2000} rows={5} className="rounded-md border border-line bg-surface p-3 font-normal" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
                </label>
                <Button type="submit" loading={send.busy} disabled={!status.ready}>{tr("Send")}</Button>
              </form>
            </Panel>
          )}
          <Panel title={tr("History")} flush className={can("messaging.send") ? "" : "xl:col-span-2"}>
            {data.messages.length === 0 ? <Empty icon="bell">{tr("No messages yet.")}</Empty> : (
              <ul className="divide-y divide-line text-sm">
                {data.messages.map((m) => (
                  <li key={m.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="font-medium">{m.restaurant ?? m.recipient}{m.subject ? ` · ${m.subject}` : ""}</p>
                      <p className="truncate text-muted">{m.body}</p>
                      <p className="text-xs text-muted">{m.recipient} · {dateText(m.at)} · {m.by ?? "–"}{m.error ? ` · ${tr(m.error)}` : ""}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      {m.is_test && <Badge>{tr("Test")}</Badge>}
                      <Badge tone={m.status === "sent" ? "success" : "danger"}>{m.status === "sent" ? tr("Sent") : tr("Failed")}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
