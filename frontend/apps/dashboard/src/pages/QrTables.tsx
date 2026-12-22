import { tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import qrcode from "qrcode-generator";
import { restaurant } from "@dineflow/mocks";
import { Badge, Button, Card, Field, Icon, Sheet, Switch } from "@dineflow/ui";
import { api, type Table } from "../api";
import { Empty, PageHeader, Stat, Stats, tableNo, useAction, useLoad } from "../kit";

function QrImage({ url }: { url: string }) {
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  // Black on white on purpose: phone cameras read it reliably in any theme.
  return <img src={qr.createDataURL(8, 16)} alt={tr("QR code")} className="size-40 rounded-md bg-white" />;
}

export function QrTables({ owner }: { owner: boolean }) {
  const [tables, reload] = useLoad<Table[]>("/dashboard/tables");
  // A link is only returned when it is made, so it lives in this screen until you leave it.
  const [links, setLinks] = useState<Record<number, string>>({});
  const [printing, setPrinting] = useState<number | null>(null);
  const [editing, setEditing] = useState<Table | null>(null);
  const [form, setForm] = useState({ name: "", area: "", seats: "4" });
  const { run, busy } = useAction();
  const sorted = [...(tables ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const missing = sorted.filter((t) => !t.has_active_qr);

  const issue = async (t: Table) => {
    const r = await api<{ qr_url: string }>(`/dashboard/tables/${t.id}/qr`, { method: "POST" });
    setLinks((l) => ({ ...l, [t.id]: r.qr_url }));
  };

  async function rotate(t: Table) {
    if (t.has_active_qr && !window.confirm(tr("Make a new QR for {0}? The printed one stops working.", t.name))) return;
    await run(() => issue(t), "New QR ready. Print it now.");
    await reload();
  }
  async function batch() {
    await run(async () => { for (const t of missing) await issue(t); }, "QR codes ready. Print them now.");
    await reload();
  }
  async function add(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api("/dashboard/tables", { method: "POST", body: { name: form.name.trim(), area: form.area.trim() || null, capacity: Number(form.seats) || null } }), "Table added");
    if (ok) { setForm((f) => ({ ...f, name: "" })); await reload(); }
  }
  async function revoke(t: Table) {
    if (!window.confirm(tr("Turn off the QR for {0}? Guests can no longer order with the printed code.", t.name))) return;
    const ok = await run(() => api(`/dashboard/tables/${t.id}/qr`, { method: "DELETE" }), "QR turned off");
    if (!ok) return;
    setLinks(({ [t.id]: _old, ...rest }) => rest);
    setEditing(null);
    await reload();
  }
  function print(id: number | null) {
    setPrinting(id);
    setTimeout(() => window.print(), 50);
  }

  const localOnly = Object.values(links).some((l) => /\/\/(localhost|127\.0\.0\.1)/.test(l));
  return (
    <section>
      <div className="print:hidden">
        <PageHeader title={tr("QR management")} subtitle={tr("One code per table. A code is shown once, so print it when you make it.")}
          action={owner && (
            <>
              {Object.keys(links).length > 0 && <Button variant="outline" onClick={() => print(null)}><Icon name="printer" size={18} />{tr("Print all shown")}</Button>}
              <Button disabled={missing.length === 0} loading={busy} onClick={() => void batch()}>{tr("+ Make missing codes (")}{missing.length})</Button>
            </>
          )} />
        <Stats>
          <Stat icon="table" label={tr("Tables")} value={String(sorted.length)} hint={tr("{0} seats", sorted.reduce((n, t) => n + (t.capacity ?? 0), 0))} />
          <Stat icon="qr" tone="success" label={tr("QR active")} value={String(sorted.length - missing.length)} />
          <Stat icon="close" tone="danger" label={tr("Without a code")} value={String(missing.length)} />
          <Stat icon="pin" tone="secondary" label={tr("Areas")} value={String(new Set(sorted.map((t) => t.area).filter(Boolean)).size)} />
        </Stats>
        {localOnly && <p role="status" className="mb-4 rounded-md bg-warning/15 p-3 text-sm text-warning">{tr("These codes point to “localhost”, which only this computer can open. To test on a phone, start DineFlow with DineFlow-Start.bat, or open this dashboard from this computer’s network address.")}</p>}
        {owner && (
          <Card className="mb-4 p-4">
            <form onSubmit={(e) => void add(e)} className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_6rem_auto]">
              <Field label={tr("Table name")} placeholder="T7" required maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Field label={tr("Area")} placeholder={tr("Terrace")} maxLength={40} value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })} />
              <Field label={tr("Seats")} type="number" min={1} max={100} value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} />
              <Button type="submit" size="lg" className="h-11" loading={busy}>{tr("Add table")}</Button>
            </form>
          </Card>
        )}
      </div>
      {tables && tables.length === 0 && <Empty icon="qr">{tr("Add your first table above.")}</Empty>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6 print:grid-cols-2">
        {sorted.map((t) => (
          <Card key={t.id} className={`grid content-start justify-items-center gap-3 p-3 text-center sm:p-5 print:break-inside-avoid ${!links[t.id] || (printing !== null && printing !== t.id) ? "print:hidden" : ""}`}>
            <p className="hidden font-display text-lg font-bold print:block">{restaurant.name}</p>
            {links[t.id] ? <QrImage url={links[t.id]!} /> : <span className="grid size-24 place-items-center rounded-md bg-low text-muted"><Icon name="qr" size={44} /></span>}
            <div>
              <h2 className="text-xl">{tr("Table")}{" "}{tableNo(t.name)}</h2>
              <p className="text-xs text-muted print:hidden">{[t.area, t.capacity && tr("{0} seats", t.capacity)].filter(Boolean).join(" · ") || " "}</p>
              <p className="hidden text-sm print:block">{tr("Scan to see the menu and order")}</p>
            </div>
            <div className="grid w-full gap-2 print:hidden">
              <Badge tone={!t.is_active ? "warning" : t.has_active_qr ? "success" : "neutral"} className="justify-self-center">{!t.is_active ? tr("Table closed") : t.has_active_qr ? tr("QR active") : tr("No QR yet")}</Badge>
              {links[t.id] && <a href={links[t.id]} target="_blank" rel="noreferrer" className="break-all font-mono text-xs text-primary underline">{links[t.id]}</a>}
              {owner && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Button size="sm" variant="outline" disabled={!links[t.id]} onClick={() => print(t.id)}>{tr("Print card")}</Button>
                  <Button size="sm" variant="soft" disabled={busy} onClick={() => void rotate(t)}>{t.has_active_qr ? tr("New code") : tr("Make code")}</Button>
                  <Button size="sm" variant="ghost" className="sm:col-span-2" onClick={() => setEditing(t)}><Icon name="edit" size={14} />{tr("Edit table")}</Button>
                </div>
              )}
            </div>
          </Card>
        ))}
      </div>
      {editing && (
        <TableForm table={editing} onClose={() => setEditing(null)} onRevoke={() => void revoke(editing)}
          onSaved={async () => { setEditing(null); await reload(); }} />
      )}
    </section>
  );
}

function TableForm({ table, onClose, onRevoke, onSaved }: { table: Table; onClose: () => void; onRevoke: () => void; onSaved: () => void }) {
  const [area, setArea] = useState(table.area ?? "");
  const [seats, setSeats] = useState(table.capacity ? String(table.capacity) : "");
  const [active, setActive] = useState(table.is_active);
  const { run, busy } = useAction();
  async function save() {
    const ok = await run(() => api(`/dashboard/tables/${table.id}`, { method: "PATCH", body: { area: area.trim() || null, capacity: Number(seats) || null, is_active: active } }), "Table saved");
    if (ok) onSaved();
  }
  return (
    <Sheet open onClose={onClose} title={tr("Table {0}", tableNo(table.name))} footer={<Button block size="lg" loading={busy} onClick={() => void save()}>{tr("Save")}</Button>}>
      <div className="grid gap-4">
        <Field label={tr("Area")} maxLength={40} value={area} onChange={(e) => setArea(e.target.value)} />
        <Field label={tr("Seats")} type="number" min={1} max={100} value={seats} onChange={(e) => setSeats(e.target.value)} />
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm"><span className="block font-medium">{tr("Table in use")}</span><span className="text-muted">{tr("A closed table cannot take orders.")}</span></span>
          <Switch label={tr("Table in use")} checked={active} onChange={setActive} />
        </div>
        {table.has_active_qr && <Button variant="outline" onClick={onRevoke}>{tr("Turn off this QR code")}</Button>}
      </div>
    </Sheet>
  );
}
