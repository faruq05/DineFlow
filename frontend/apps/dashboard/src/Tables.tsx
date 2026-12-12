import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge, Button, Card, Field, useToast } from "@dineflow/ui";
import { api } from "./api";

interface Table { id: number; name: string; capacity: number | null; has_active_qr: boolean }

export function Tables({ owner }: { owner: boolean }) {
  const toast = useToast();
  const [tables, setTables] = useState<Table[]>([]);
  const [links, setLinks] = useState<Record<number, string>>({});
  const [name, setName] = useState("");
  const fail = useCallback((e: Error) => toast(e.message), [toast]);
  const load = useCallback(() => api<{ data: Table[] }>("/dashboard/tables").then((r) => setTables(r.data), fail), [fail]);
  useEffect(() => { void load(); }, [load]);

  function add(e: FormEvent) {
    e.preventDefault();
    api("/dashboard/tables", { method: "POST", body: { name: name.trim() } }).then(() => { setName(""); void load(); }, fail);
  }

  function issue(t: Table) {
    if (t.has_active_qr && !window.confirm(`Make a new QR for ${t.name}? The printed one stops working.`)) return;
    api<{ qr_url: string }>(`/dashboard/tables/${t.id}/qr`, { method: "POST" })
      .then((r) => { setLinks((l) => ({ ...l, [t.id]: r.qr_url })); void load(); }, fail);
  }

  return (
    <section aria-labelledby="tables-h">
      <h1 id="tables-h" className="text-2xl">Tables and QR links</h1>
      <p className="mb-5 text-sm text-muted">A link is shown once, when you create it. Put it in the table’s QR code.</p>
      {owner && (
        <form onSubmit={add} className="mb-5 flex max-w-sm items-end gap-2">
          <div className="flex-1"><Field label="New table name" placeholder="T7" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <Button type="submit">Add</Button>
        </form>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tables.map((t) => (
          <Card key={t.id} className="grid content-start gap-3 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg">{t.name}</h2>
              <Badge tone={t.has_active_qr ? "success" : "neutral"}>{t.has_active_qr ? "QR active" : "No QR"}</Badge>
            </div>
            {links[t.id] && <a href={links[t.id]} target="_blank" rel="noreferrer" className="break-all text-sm text-primary underline">{links[t.id]}</a>}
            {owner && <Button size="sm" variant="soft" onClick={() => issue(t)}>{t.has_active_qr ? "New QR link" : "Create QR link"}</Button>}
          </Card>
        ))}
      </div>
    </section>
  );
}
