import { tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { Badge, Button, Card, Field, Switch, useToast } from "@dineflow/ui";
import { api } from "../api";
import { useAction, useLoad } from "../kit";

interface Account { store_id: string | null; password_hint: string | null; configured: boolean; is_sandbox: boolean; is_active: boolean; available: boolean; enabled_by_platform: boolean; ipn_url: string }

/** The restaurant's own SSLCommerz store: guests' online payments go straight to it. */
export function PaymentAccount() {
  const [data, reload] = useLoad<Account>("/dashboard/payment-account");
  if (!data) return <p role="status" className="text-sm text-muted">{tr("Loading…")}</p>;
  return <Form key={`${data.store_id}${data.is_active}`} account={data} reload={reload} />;
}

function Form({ account, reload }: { account: Account; reload: () => Promise<unknown> }) {
  const [f, setF] = useState({ store_id: account.store_id ?? "", store_password: "", is_sandbox: account.is_sandbox, is_active: account.is_active });
  const { run, busy } = useAction();
  const toast = useToast();
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await api("/dashboard/payment-account", { method: "PUT", body: { ...f, store_password: f.store_password || null } });
      await reload();
      toast(tr("Saved"));
    });
  };
  const test = () => run(async () => {
    const r = await api<{ data: { ok: boolean; message: string } }>("/dashboard/payment-account/test", { method: "POST" });
    toast(tr(r.data.message));
  });
  const remove = () => run(async () => {
    await api("/dashboard/payment-account", { method: "DELETE" });
    await reload();
    toast(tr("Removed"));
  });
  return (
    <Card className="grid max-w-xl gap-3 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{tr("Online payments (SSLCommerz)")}</h2>
        <Badge tone={account.is_active && account.enabled_by_platform ? (account.is_sandbox ? "warning" : "success") : "danger"}>
          {!account.enabled_by_platform ? tr("Off") : account.is_active ? (account.is_sandbox ? tr("Test") : tr("Live")) : tr("Not set up")}
        </Badge>
      </div>
      <p className="text-sm text-muted">{tr("Money goes straight to your own SSLCommerz account. DineFlow never holds it.")}</p>
      {!account.enabled_by_platform && <p role="alert" className="rounded-md border border-line bg-low p-3 text-sm">{tr("Online payment is turned off by DineFlow. Guests pay at the restaurant. Ask DineFlow support to turn it on.")}</p>}
      {!account.available && <p role="alert" className="text-sm text-muted">{tr("Online payment is not set up on this server yet. Ask DineFlow support.")}</p>}
      <form className="grid gap-3" onSubmit={save}>
        <Field label={tr("Store ID")} required maxLength={100} autoComplete="off" value={f.store_id} onChange={(e) => setF({ ...f, store_id: e.target.value })} />
        <Field label={tr("Store password")} type="password" autoComplete="new-password" required={!account.configured} maxLength={200}
          hint={account.configured ? tr("Saved. Leave empty to keep it.") + (account.password_hint ? ` (…${account.password_hint})` : "") : undefined}
          value={f.store_password} onChange={(e) => setF({ ...f, store_password: e.target.value })} />
        <div className="flex items-center justify-between gap-3 text-sm"><span>{tr("Sandbox store (no real money)")}</span><Switch label={tr("Sandbox store (no real money)")} checked={f.is_sandbox} onChange={(v) => setF({ ...f, is_sandbox: v })} /></div>
        <div className="flex items-center justify-between gap-3 text-sm"><span>{tr("Offer online payment to guests")}</span><Switch label={tr("Offer online payment to guests")} checked={f.is_active} onChange={(v) => setF({ ...f, is_active: v })} /></div>
        <p className="break-all text-xs text-muted">{tr("In your SSLCommerz panel, set the IPN address to:")} {account.ipn_url}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy} disabled={!account.available}>{tr("Save")}</Button>
          {account.configured && <Button type="button" variant="outline" disabled={busy} onClick={() => void test()}>{tr("Test connection")}</Button>}
          {account.configured && <Button type="button" variant="outline" disabled={busy} onClick={() => void remove()}>{tr("Remove")}</Button>}
        </div>
      </form>
    </Card>
  );
}
