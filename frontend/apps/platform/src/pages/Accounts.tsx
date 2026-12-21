import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, Stat, Stats, dateText, fromMinor, money, toMinor, useAction, useCan, useLoad } from "../kit";
import type { Account, AccountTx, Transfer } from "../types";

const TYPE_TEXT: Record<Account["type"], string> = { cash: "Cash", bank: "Bank", mfs: "Mobile money" };
const KIND_TEXT: Record<string, string> = { payment: "Payment received", refund: "Refund", income: "Other income", expense: "Expense paid", transfer_in: "Transfer in", transfer_out: "Transfer out" };

/** The company's cash, bank and mobile money accounts. Balances are worked out from every recorded movement, never typed in. */
export function Accounts() {
  const can = useCan();
  const [accounts, reload] = useLoad<Account[]>("/platform/finance/accounts");
  const [transfers, reloadTransfers] = useLoad<Transfer[]>("/platform/finance/transfers");
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState(false);
  const [opened, setOpened] = useState<Account | null>(null);
  const manage = can("finance.manage");
  const cur = accounts?.[0]?.currency ?? "BDT";
  const active = (accounts ?? []).filter((a) => a.active);
  const refresh = () => { void reload(); void reloadTransfers(); };

  return (
    <>
      <PageHeader title={tr("Cash and accounts")} subtitle={tr("Where DineFlow's money is. Moving money between accounts is not income or expense.")}
        action={manage && <>
          <Button variant="outline" onClick={() => setMoving(true)} disabled={active.length < 2}>{tr("Transfer")}</Button>
          <Button onClick={() => setCreating(true)}>{tr("New account")}</Button>
        </>} />
      {!accounts ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : accounts.length === 0 ? <Empty icon="cash">{tr("No accounts yet. Add the cash box, bank and mobile money accounts you use.")}</Empty> : (
        <>
          <Stats>
            <Stat icon="coin" label={tr("Total across active accounts")} value={money(active.reduce((s, a) => s + a.balance_minor, 0), cur)} hint={tr("{0} accounts", active.length)} />
          </Stats>
          <div className="mb-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {accounts.map((a) => (
              <Card key={a.id} className="grid gap-1 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-semibold">{a.name}</p><p className="text-xs text-muted">{tr(TYPE_TEXT[a.type])}</p></div>
                  {!a.active && <Badge>{tr("Inactive")}</Badge>}
                </div>
                <p className="df-price text-2xl">{money(a.balance_minor, a.currency)}</p>
                <div className="mt-1 flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => setOpened(a)}>{tr("Transactions")}</Button>
                  {manage && <ToggleActive account={a} onDone={refresh} />}
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
      <Panel title={tr("Transfers")} flush>
        {!transfers ? <p className="p-4 text-sm text-muted">{tr("Loading…")}</p> : transfers.length === 0 ? <p className="p-4 text-sm text-muted">{tr("No transfers yet.")}</p> : (
          <ul className="divide-y divide-line">
            {transfers.map((t) => (
              <li key={t.id} className="flex flex-wrap justify-between gap-2 px-4 py-2.5 text-sm"><span>{dateText(t.date)} · {t.from} → {t.to}{t.note && <span className="text-muted"> · {t.note}</span>}</span><span className="df-price">{money(t.amount_minor, cur)}</span></li>
            ))}
          </ul>
        )}
      </Panel>
      {creating && <NewAccount onClose={() => setCreating(false)} onDone={() => { setCreating(false); refresh(); }} />}
      {moving && <TransferSheet accounts={active} onClose={() => setMoving(false)} onDone={() => { setMoving(false); refresh(); }} />}
      {opened && <TransactionsSheet account={opened} onClose={() => setOpened(null)} />}
    </>
  );
}

function ToggleActive({ account, onDone }: { account: Account; onDone: () => void }) {
  const { run, busy } = useAction();
  return <Button size="sm" variant="outline" loading={busy} onClick={() => void run(async () => { await api(`/platform/finance/accounts/${account.id}`, { method: "PATCH", body: { is_active: !account.active } }); onDone(); }, account.active ? tr("Account switched off") : tr("Account switched on"))}>{account.active ? tr("Switch off") : tr("Switch on")}</Button>;
}

function NewAccount({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: "", type: "cash", opening: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("New account")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api("/platform/finance/accounts", { method: "POST", body: { name: form.name, type: form.type, opening_balance_minor: form.opening ? toMinor(form.opening) ?? 0 : 0 } });
        onDone();
      }, tr("Account added")); }}>
        <Field label={tr("Name")} required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Select label={tr("Type")} value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={(Object.keys(TYPE_TEXT) as Account["type"][]).map((k) => ({ value: k, label: tr(TYPE_TEXT[k]) }))} />
        <Field label={tr("Opening balance")} inputMode="decimal" hint={tr("What the account holds today. It cannot be changed once money has moved.")} value={form.opening} onChange={(e) => setForm({ ...form, opening: e.target.value })} />
        <Button type="submit" size="lg" loading={busy}>{tr("Add account")}</Button>
      </form>
    </Sheet>
  );
}

function TransferSheet({ accounts, onClose, onDone }: { accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ from: String(accounts[0]?.id ?? ""), to: String(accounts[1]?.id ?? ""), amount: "", date: "", note: "" });
  const { run, busy } = useAction();
  const amount = toMinor(form.amount);
  const opts = accounts.map((a) => ({ value: String(a.id), label: `${a.name} (${money(a.balance_minor, a.currency)})` }));
  return (
    <Sheet open onClose={onClose} title={tr("Transfer between accounts")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (!amount) return; void run(async () => {
        await api("/platform/finance/transfers", { method: "POST", body: { from_account_id: Number(form.from), to_account_id: Number(form.to), amount_minor: amount, transferred_on: form.date || null, note: form.note || null } });
        onDone();
      }, tr("Transfer recorded")); }}>
        <Select label={tr("From")} value={form.from} onChange={(v) => setForm({ ...form, from: v })} options={opts} />
        <Select label={tr("To")} value={form.to} onChange={(v) => setForm({ ...form, to: v })} options={opts} />
        <Field label={tr("Amount")} inputMode="decimal" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <Field label={tr("Date")} type="date" hint={tr("Leave empty for today")} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Field label={tr("Note")} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!amount || form.from === form.to}>{tr("Transfer")}</Button>
      </form>
    </Sheet>
  );
}

function TransactionsSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const [rows] = useLoad<AccountTx[]>(`/platform/finance/accounts/${account.id}/transactions`);
  return (
    <Sheet open onClose={onClose} title={account.name} side="center">
      {!rows ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : rows.length === 0 ? <Empty icon="cash">{tr("No movements yet.")}</Empty> : (
        <ul className="divide-y divide-line rounded-md border border-line text-sm">
          {rows.map((r, i) => (
            <li key={i} className="grid gap-0.5 px-3 py-2.5">
              <div className="flex justify-between gap-2"><span>{r.label}</span><span className={r.amount_minor < 0 ? "df-price text-danger" : "df-price text-success"}>{r.amount_minor < 0 ? "−" : "+"}{money(Math.abs(r.amount_minor), account.currency)}</span></div>
              <div className="flex justify-between text-xs text-muted"><span>{tr(KIND_TEXT[r.kind] ?? r.kind)} · {dateText(r.at)}{r.reference ? ` · ${r.reference}` : ""}</span><span>{tr("Balance {0}", money(r.balance_minor, account.currency))}</span></div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">{tr("Opening balance {0}", fromMinor(account.opening_balance_minor) || "0")}</p>
    </Sheet>
  );
}
