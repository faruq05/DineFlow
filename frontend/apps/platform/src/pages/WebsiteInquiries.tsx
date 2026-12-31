import { localeFor, tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { Empty, Pills, useAction, useCan, useLoad } from "../kit";

type Status = "new" | "contacted" | "closed";
interface Inquiry {
  id: string; reference: string; kind: "contact" | "demo"; topic: string | null; status: Status; name: string; email: string; phone: string | null;
  restaurant_name: string | null; restaurant_type: string | null; branches: number | null; preferred_time: string | null; message: string | null;
  note: string | null; handled_by: string | null; handled_at: string | null; created_at: string;
}
const STATUS: Record<Status, { label: string; tone: "primary" | "success" | "neutral" }> = {
  new: { label: "New", tone: "primary" }, contacted: { label: "Contacted", tone: "success" }, closed: { label: "Closed", tone: "neutral" },
};
const TOPIC: Record<string, string> = { general: "General question", onboarding: "Restaurant onboarding", subscription: "Subscription", partnership: "Partnership", support: "Support" };
const TYPE: Record<string, string> = { restaurant: "Restaurant", cafe: "Café", "fine-dining": "Fine dining", "fast-casual": "Fast casual", hotel: "Hotel dining", other: "Other" };
const about = (i: Inquiry) => (i.kind === "demo" ? tr("Demo request") : tr(TOPIC[i.topic ?? ""] ?? "General question"));
const stamp = (iso: string) => new Date(iso).toLocaleString(localeFor(), { dateStyle: "medium", timeStyle: "short" });

/** Messages and demo requests sent from the public website. */
export function WebsiteInquiries({ openId }: { openId: string | null }) {
  const go = useNavigate();
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const params = new URLSearchParams();
  if (status !== "all") params.set("status", status);
  if (query.trim()) params.set("q", query.trim());
  const [list, reload] = useLoad<Inquiry[]>(`/platform/support/inquiries?${params}`, 20000);
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72"><Field label={tr("Search name, restaurant, email or phone")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>
        <Pills label={tr("Status")} value={status} onChange={setStatus} items={[{ value: "all", label: tr("All") }, ...(Object.keys(STATUS) as Status[]).map((s) => ({ value: s, label: tr(STATUS[s].label) }))]} />
      </div>
      {!list ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : list.length === 0 ? <Empty icon="orders">{tr("No website messages match.")}</Empty> : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead className="border-b border-line text-left text-xs text-muted"><tr>
              <th className="px-4 py-2.5 font-medium">{tr("Reference")}</th><th className="px-2 py-2.5 font-medium">{tr("From")}</th><th className="px-2 py-2.5 font-medium">{tr("About")}</th>
              <th className="px-2 py-2.5 font-medium">{tr("Status")}</th><th className="px-4 py-2.5 font-medium">{tr("Received")}</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {list.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-fg/4" onClick={() => go(`/support/website/${i.id}`)}>
                  <td className="px-4 py-2.5"><button type="button" className="cursor-pointer font-mono text-xs underline">{i.reference}</button></td>
                  <td className="px-2 py-2.5">{i.restaurant_name ?? i.name}<span className="block text-xs text-muted">{i.name} · {i.email}</span></td>
                  <td className="px-2 py-2.5 text-muted">{about(i)}</td>
                  <td className="px-2 py-2.5"><Badge tone={STATUS[i.status].tone}>{tr(STATUS[i.status].label)}</Badge></td>
                  <td className="px-4 py-2.5 text-muted">{stamp(i.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {openId && <InquirySheet key={openId} id={openId} onClose={() => go("/support/website")} onChanged={() => void reload()} />}
    </>
  );
}

function InquirySheet({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const can = useCan();
  const [i, reload] = useLoad<Inquiry>(`/platform/support/inquiries/${id}`);
  const [note, setNote] = useState("");
  const { run, busy } = useAction();
  const saved = i?.note ?? "";
  useEffect(() => setNote(saved), [saved]);
  const patch = (body: Record<string, unknown>) => void run(async () => { await api(`/platform/support/inquiries/${id}`, { method: "PATCH", body }); await reload(); onChanged(); }, tr("Saved"));
  const facts: [string, string | number | null][] = i ? [
    [tr("Phone"), i.phone], [tr("Restaurant"), i.restaurant_name], [tr("Type"), i.restaurant_type && tr(TYPE[i.restaurant_type] ?? i.restaurant_type)],
    [tr("Branches"), i.branches], [tr("Preferred time"), i.preferred_time], [tr("Received"), stamp(i.created_at)],
  ] : [];
  return (
    <Sheet open onClose={onClose} title={i ? `${i.reference} · ${about(i)}` : tr("Website message")} side="center">
      {!i ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 text-sm">
          <p><span className="font-semibold">{i.name}</span> · <a className="text-primary underline" href={`mailto:${i.email}`}>{i.email}</a></p>
          <dl className="grid gap-2 sm:grid-cols-2">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
          {i.message && <p className="whitespace-pre-wrap rounded-md bg-fg/6 p-3">{i.message}</p>}
          {can("support.manage") ? (
            <form className="grid gap-3 rounded-md border border-line p-3" onSubmit={(e) => { e.preventDefault(); patch({ note: note.trim() || null }); }}>
              <Select label={tr("Status")} value={i.status} onChange={(v) => patch({ status: v })} options={(Object.keys(STATUS) as Status[]).map((s) => ({ value: s, label: tr(STATUS[s].label) }))} />
              <label className="grid gap-1.5"><span className="font-medium">{tr("Note for DineFlow staff")}</span>
                <textarea rows={3} maxLength={3000} value={note} onChange={(e) => setNote(e.target.value)} className="rounded-md border border-line bg-surface p-3 focus:border-primary" /></label>
              <Button type="submit" loading={busy} disabled={note.trim() === saved}>{tr("Save note")}</Button>
            </form>
          ) : i.note && <p className="text-muted">{i.note}</p>}
          {i.handled_by && i.handled_at && <p className="text-xs text-muted">{tr("Last changed by {0}, {1}", i.handled_by, stamp(i.handled_at))}</p>}
        </div>
      )}
    </Sheet>
  );
}
