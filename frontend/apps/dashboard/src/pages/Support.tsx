import { tr } from "@dineflow/i18n";
import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api, session } from "../api";
import { Empty, PageHeader, Panel, Pills, useAction, useLoad } from "../kit";

type Status = "open" | "in_progress" | "waiting_restaurant" | "resolved" | "closed";
interface Ticket { id: string; number: string; category: string; subject: string; status: Status; created_at: string; last_activity_at: string; closed_at: string | null }
interface Message { id: number; side: "restaurant" | "platform"; author: string; body: string; at: string; attachments: { id: number; name: string; size: number; mime: string }[] }
interface Thread extends Ticket { messages: Message[] }

const STATUS: Record<Status, { label: string; tone: "primary" | "warning" | "success" | "neutral" | "accent" }> = {
  open: { label: "Open", tone: "primary" },
  in_progress: { label: "In progress", tone: "accent" },
  waiting_restaurant: { label: "Waiting for you", tone: "warning" },
  resolved: { label: "Resolved", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
};
const CATEGORY: Record<string, string> = { technical: "Technical issue", billing: "Billing", account: "Account", feature: "Feature request", other: "Other" };
export const TicketStatus = ({ status }: { status: Status }) => <Badge tone={STATUS[status].tone}>{tr(STATUS[status].label)}</Badge>;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Files stay private on the server, so they are fetched with the sign-in token and opened from memory. */
async function openFile(id: number, name: string) {
  const res = await fetch(`/api/v1/dashboard/help/attachments/${id}`, { headers: { Authorization: `Bearer ${session.get() ?? ""}` } });
  if (!res.ok) return;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function Files({ files, onChange }: { files: File[]; onChange: (f: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium">{tr("Attachments")}</p>
      <input ref={input} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.txt" className="text-sm"
        onChange={(e) => onChange(Array.from(e.target.files ?? []).slice(0, 5))} />
      <p className="text-xs text-muted">{tr("Up to 5 files of 5 MB: pictures, PDF or text.")}{files.length > 0 && ` ${files.map((f) => f.name).join(", ")}`}</p>
    </div>
  );
}

export function Support({ onRead }: { onRead: () => void }) {
  const [status, setStatus] = useState("all");
  const [tickets, reload] = useLoad<Ticket[]>(`/dashboard/help/tickets${status === "all" ? "" : `?status=${status}`}`, 20000);
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader title={tr("Support tickets")} subtitle={tr("Ask DineFlow for help. Every answer stays here.")} action={<Button onClick={() => setCreating(true)}>{tr("New ticket")}</Button>} />
      <Updates onRead={onRead} />
      <div className="mb-3"><Pills label={tr("Status")} value={status} onChange={setStatus} items={[{ value: "all", label: tr("All") }, ...(Object.keys(STATUS) as Status[]).map((s) => ({ value: s, label: tr(STATUS[s].label) }))]} /></div>
      {!tickets ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : tickets.length === 0 ? <Empty icon="orders">{tr("No tickets yet. Use New ticket when you need help.")}</Empty> : (
        <Card className="divide-y divide-line">
          {tickets.map((t) => (
            <Link key={t.id} to={`/help/support/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 hover:bg-fg/4">
              <span className="font-mono text-xs text-muted">{t.number}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{t.subject}</span>
              <span className="text-xs text-muted">{tr(CATEGORY[t.category] ?? t.category)}</span>
              <TicketStatus status={t.status} />
              <span className="w-full text-xs text-muted sm:w-auto">{when(t.last_activity_at)}</span>
            </Link>
          ))}
        </Card>
      )}
      {creating && <NewTicket onClose={() => setCreating(false)} onCreated={() => { setCreating(false); void reload(); }} />}
    </>
  );
}

function NewTicket({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState({ category: "technical", subject: "", body: "" });
  const [files, setFiles] = useState<File[]>([]);
  const { run, busy } = useAction();
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = new FormData();
    body.set("category", f.category);
    body.set("subject", f.subject);
    body.set("body", f.body);
    files.forEach((file) => body.append("attachments[]", file));
    void run(async () => { await api("/dashboard/help/tickets", { method: "POST", body }); onCreated(); }, "Ticket sent");
  };
  return (
    <Sheet open onClose={onClose} title={tr("New ticket")} side="right">
      <form className="grid gap-3" onSubmit={submit}>
        <Select label={tr("What is it about?")} value={f.category} onChange={(v) => setF({ ...f, category: v })} options={Object.entries(CATEGORY).map(([value, label]) => ({ value, label: tr(label) }))} />
        <Field label={tr("Subject")} required minLength={3} maxLength={160} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        <label className="grid gap-1 text-sm font-medium">{tr("Describe the problem")}
          <textarea required rows={6} minLength={5} maxLength={5000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <Files files={files} onChange={setFiles} />
        <Button type="submit" loading={busy}>{tr("Send ticket")}</Button>
      </form>
    </Sheet>
  );
}

export function TicketPage({ onRead }: { onRead: () => void }) {
  const { id = "" } = useParams();
  const [t, reload] = useLoad<Thread>(`/dashboard/help/tickets/${id}`, 15000);
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const { run, busy } = useAction();
  if (!t) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  const closed = t.status === "closed";
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const form = new FormData();
    form.set("body", body);
    files.forEach((file) => form.append("attachments[]", file));
    void run(async () => { await api(`/dashboard/help/tickets/${id}/messages`, { method: "POST", body: form }); setBody(""); setFiles([]); await reload(); onRead(); });
  };
  const change = (action: "close" | "reopen") => void run(async () => { await api(`/dashboard/help/tickets/${id}/${action}`, { method: "POST" }); await reload(); });
  return (
    <>
      <PageHeader title={`${t.number} · ${t.subject}`} subtitle={`${tr(CATEGORY[t.category] ?? t.category)} · ${when(t.created_at)}`}
        action={<><TicketStatus status={t.status} /><Link to="/help/support" className="text-sm text-primary underline">{tr("All tickets")}</Link></>} />
      <div className="grid gap-3">
        {t.messages.map((m) => (
          <Card key={m.id} className={m.side === "platform" ? "border-primary/40 bg-primary/5 p-4" : "p-4"}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs text-muted"><span className="font-semibold text-fg">{m.author}</span><span>{when(m.at)}</span></div>
            <p className="whitespace-pre-wrap text-sm">{m.body}</p>
            {m.attachments.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {m.attachments.map((a) => <li key={a.id}><Button size="sm" variant="outline" onClick={() => void openFile(a.id, a.name)}>{a.name} · {size(a.size)}</Button></li>)}
              </ul>
            )}
          </Card>
        ))}
      </div>
      <div className="mt-4">
        {closed ? (
          <Panel title={tr("This ticket is closed")} action={<Button size="sm" variant="outline" loading={busy} onClick={() => change("reopen")}>{tr("Reopen")}</Button>}>
            <p className="text-sm text-muted">{tr("You can reopen it for 14 days after it was closed. After that, please raise a new ticket.")}</p>
          </Panel>
        ) : (
          <Panel title={tr("Reply")} action={<Button size="sm" variant="outline" loading={busy} onClick={() => change("close")}>{tr("Close ticket")}</Button>}>
            <form className="grid gap-3" onSubmit={send}>
              <textarea required rows={4} maxLength={5000} aria-label={tr("Reply")} value={body} onChange={(e) => setBody(e.target.value)} className="rounded-md border border-line bg-surface p-3 text-sm focus:border-primary" />
              <Files files={files} onChange={setFiles} />
              <Button type="submit" loading={busy} disabled={!body.trim()} className="justify-self-start">{tr("Send reply")}</Button>
            </form>
          </Panel>
        )}
      </div>
    </>
  );
}

interface Note { id: number; kind: string; title: string; link: string | null; read: boolean; at: string }

/** What DineFlow has done since the owner last looked: replies, approvals, payments. */
export function Updates({ onRead }: { onRead: () => void }) {
  const [notes, reload] = useLoad<Note[]>("/dashboard/help/notifications", 30000);
  const { run, busy } = useAction();
  const unread = (notes ?? []).filter((n) => !n.read);
  if (unread.length === 0) return null;
  return (
    <Panel title={tr("Updates from DineFlow")} className="mb-4" action={<Button size="sm" variant="outline" loading={busy} onClick={() => void run(async () => { await api("/dashboard/help/notifications/read", { method: "POST" }); await reload(); onRead(); })}>{tr("Mark as read")}</Button>}>
      <ul className="grid gap-1.5 text-sm">
        {unread.slice(0, 6).map((n) => (
          <li key={n.id} className="flex justify-between gap-3"><span>{n.link ? <Link to={n.link} className="underline">{n.title}</Link> : n.title}</span><span className="shrink-0 text-xs text-muted">{when(n.at)}</span></li>
        ))}
      </ul>
    </Panel>
  );
}
