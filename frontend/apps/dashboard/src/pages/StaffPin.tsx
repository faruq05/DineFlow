import { tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, Field } from "@dineflow/ui";
import { api } from "../api";
import { useAction, useLoad } from "../kit";

/** Set or clear one staff member's PIN. The PIN is 4 to 6 digits and is only used on an enrolled device. */
export function PinControl({ id, hasPin, onChanged }: { id: number; hasPin: boolean; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const { run, busy } = useAction();
  async function save(e: FormEvent, value: string | null) {
    e.preventDefault();
    const ok = await run(() => api(`/dashboard/staff/${id}/pin`, { method: "PUT", body: { pin: value } }), value ? "PIN saved" : "PIN removed");
    if (ok) { setOpen(false); setPin(""); onChanged(); }
  }
  if (!open) {
    return <Button size="sm" variant="outline" onClick={() => setOpen(true)}>{hasPin ? tr("Change PIN") : tr("Set PIN")}</Button>;
  }
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => void save(e, pin)}>
      <Field label={tr("PIN")} inputMode="numeric" pattern="[0-9]{4,6}" required maxLength={6} autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      <Button type="submit" size="sm" loading={busy}>{tr("Save")}</Button>
      {hasPin && <Button type="button" size="sm" variant="outline" onClick={(e) => void save(e, null)}>{tr("Remove")}</Button>}
    </form>
  );
}

interface Device { id: number; name: string; enrolled: boolean; last_used_at: string | null }

/** Tablets and phones that may sign staff in with a PIN. A new device gets a code that works once, for 30 minutes. */
export function Devices() {
  const [devices, reload] = useLoad<Device[]>("/dashboard/devices");
  const { run, busy } = useAction();
  const [name, setName] = useState("");
  const [code, setCode] = useState<{ name: string; code: string } | null>(null);
  async function add(e: FormEvent) {
    e.preventDefault();
    let issued = "";
    const ok = await run(async () => { issued = (await api<{ code: string }>("/dashboard/devices", { method: "POST", body: { name } })).code; });
    if (ok) { setCode({ name, code: issued }); setName(""); await reload(); }
  }
  return (
    <Card className="grid gap-3 p-5">
      <h2 className="text-lg">{tr("Staff devices")}</h2>
      <p className="text-sm text-muted">{tr("Staff can sign in with a PIN on devices you enrol. On the device, open the dashboard and choose “Enrol this device”.")}</p>
      {code && (
        <p role="status" className="rounded-md bg-primary/10 p-3 text-sm">
          {tr("Code for {0}:", code.name)} <strong className="font-mono text-lg tracking-widest">{code.code}</strong>
          <span className="block text-xs text-muted">{tr("Works once, for 30 minutes.")}</span>
        </p>
      )}
      <ul className="divide-y divide-line">
        {devices?.map((d) => (
          <li key={d.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{d.name}</span>
            <Badge tone={d.enrolled ? "success" : "neutral"}>{d.enrolled ? tr("Enrolled") : tr("Waiting for code")}</Badge>
            <Button size="sm" variant="outline" onClick={() => void run(() => api(`/dashboard/devices/${d.id}`, { method: "DELETE" }), "Device removed").then(reload)}>{tr("Remove")}</Button>
          </li>
        ))}
      </ul>
      <form className="flex items-end gap-2" onSubmit={(e) => void add(e)}>
        <Field label={tr("Device name")} required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" loading={busy}>{tr("Add device")}</Button>
      </form>
    </Card>
  );
}
