import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Button, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, Stat, Stats, dateText, money, toMinor, useAction, useCan, useLoad, ToneBars } from "../kit";

interface Holder { id: number; name: string; email: string | null; is_active: boolean; shares: number; ownership_percent: number; invested_minor: number; distributions_received_minor: number }
interface Holders { data: Holder[]; currency: string; as_of: string; total_shares: number; capital_minor: number }
interface LedgerLine { id: number; type: string; shares: number; date: string; counterparty: string | null; note: string | null; held_after: number }
interface Ledger { data: LedgerLine[]; holder: { id: number; name: string }; shares: number }
interface Investment { id: number; shareholder: string; account: string; amount_minor: number; date: string; note: string | null; shares: number }
interface Payout { shareholder: string; shares: number; amount_minor: number }
interface Distribution { id: number; period_from: string; period_to: string; record_date: string; amount_minor: number; status: "declared" | "paid"; paid_on: string | null; account: string | null; payouts: Payout[] }
interface Distributions { data: Distribution[]; currency: string; distributable_minor: number | null }
interface Agreement { id: number; recipient: string; type: "percent" | "fixed"; basis: "revenue" | "net_profit" | null; rate_bp: number | null; fixed_minor: number | null; starts_on: string; ends_on: string | null; is_active: boolean; earned_minor: number; paid_minor: number; outstanding_minor: number }
interface Entry { id: number; recipient: string; type: string; basis: string | null; period_from: string; period_to: string; basis_minor: number | null; amount_minor: number; status: "earned" | "paid"; paid_on: string | null; account: string | null }

interface AccountOption { id: number; name: string }

const TYPE_TEXT: Record<string, string> = { revenue: "Earned revenue", net_profit: "Net profit", percent: "Percentage", fixed: "Fixed amount" };
const LEDGER_TEXT: Record<string, string> = { issue: "Shares issued", transfer_in: "Shares received", transfer_out: "Shares sent" };
const pct = (bp: number) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, "")}%`;

/** Shareholders, the share ledger, investments, profit distributions and commissions. Every figure opens its records. */
export function Equity() {
  const can = useCan();
  const manage = can("shareholders.manage");
  const [holders, reloadHolders] = useLoad<Holders>("/platform/shareholders");
  const [investments, reloadInvestments] = useLoad<{ data: Investment[]; total_minor: number }>("/platform/shareholders/investments");
  const [distributions, reloadDistributions] = useLoad<Distributions>("/platform/shareholders/distributions");
  const [agreements, reloadAgreements] = useLoad<{ data: Agreement[] }>("/platform/commissions/agreements");
  const [entries, reloadEntries] = useLoad<{ data: Entry[]; outstanding_minor: number }>("/platform/commissions/entries");
  const [accounts] = useLoad<{ data: AccountOption[] }>("/platform/payment-accounts");
  const [ledgerOf, setLedgerOf] = useState<Holder | null>(null);
  const [sheet, setSheet] = useState<null | "holder" | "share" | "investment" | "distribution" | "agreement">(null);
  const [paying, setPaying] = useState<{ kind: "distribution" | "entry"; id: number; amount: number } | null>(null);
  const [accruing, setAccruing] = useState<Agreement | null>(null);

  const currency = holders?.currency ?? "BDT";
  const reloadAll = () => { void reloadHolders(); void reloadInvestments(); void reloadDistributions(); void reloadAgreements(); void reloadEntries(); };
  const activeAccounts = accounts?.data ?? [];
  const money0 = (v: number | null | undefined) => (v == null ? tr("Not set up yet") : money(v, currency));

  return (
    <>
      <PageHeader title={tr("Shareholders and commissions")} subtitle={tr("Who owns DineFlow, what they put in, and what they are paid.")}
        action={manage ? <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setSheet("holder")}>{tr("Add shareholder")}</Button>
          <Button size="sm" variant="outline" onClick={() => setSheet("share")}>{tr("Issue or move shares")}</Button>
          <Button size="sm" onClick={() => setSheet("investment")}>{tr("Record investment")}</Button>
        </div> : undefined} />

      <Stats>
        <Stat label={tr("Shares in issue")} value={String(holders?.total_shares ?? 0)} hint={tr("As of {0}", dateText(holders?.as_of ?? null))} icon="users" />
        <Stat label={tr("Capital invested")} value={money0(holders?.capital_minor)} hint={tr("Cash from shareholders. Not revenue.")} icon="coin" tone="success" />
        <Stat label={tr("Distributable profit")} value={money0(distributions?.distributable_minor)} hint={tr("Net profit to today, less distributions declared")} icon="chart" tone="accent" />
        <Stat label={tr("Commission owed")} value={money0(entries?.outstanding_minor)} hint={tr("Earned and not yet paid")} icon="cash" tone="secondary" />
      </Stats>

      {(holders?.data ?? []).some((h) => h.shares > 0) && (
        <Panel title={tr("Ownership")} className="mb-4">
          <ToneBars rows={(holders?.data ?? []).filter((h) => h.shares > 0).map((h, i) => ({ label: h.name, value: h.shares, shown: `${h.ownership_percent}%`, tone: (["primary", "success", "warning", "info", "danger"] as const)[i % 5] }))} />
        </Panel>
      )}

      <Panel title={tr("Shareholders")} flush className="mb-4">
        {(holders?.data ?? []).length === 0 ? <Empty icon="users">{tr("No shareholders yet.")}</Empty> : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2.5 font-medium">{tr("Name")}</th>
                <th className="px-2 py-2.5 text-right font-medium">{tr("Shares")}</th>
                <th className="px-2 py-2.5 text-right font-medium">{tr("Ownership")}</th>
                <th className="px-2 py-2.5 text-right font-medium">{tr("Invested")}</th>
                <th className="px-4 py-2.5 text-right font-medium">{tr("Profit received")}</th>
              </tr>
            </thead>
            <tbody>
              {holders!.data.map((h) => (
                <tr key={h.id} className="border-t border-line">
                  <td className="px-4 py-2.5">{h.name}{!h.is_active && <span className="ml-2 text-xs text-muted">{tr("Inactive")}</span>}</td>
                  <td className="px-2 py-2.5 text-right"><button type="button" className="df-price underline decoration-dotted underline-offset-4" onClick={() => setLedgerOf(h)}>{h.shares}</button></td>
                  <td className="px-2 py-2.5 text-right">{h.ownership_percent}%</td>
                  <td className="px-2 py-2.5 text-right df-price">{money(h.invested_minor, currency)}</td>
                  <td className="px-4 py-2.5 text-right df-price">{money(h.distributions_received_minor, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title={tr("Investments")} flush>
          {(investments?.data ?? []).length === 0 ? <Empty icon="coin">{tr("No investments recorded.")}</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {investments!.data.map((v) => (
                <li key={v.id} className="flex justify-between gap-3 px-4 py-2.5">
                  <span>{v.shareholder} · {v.account}<span className="block text-xs text-muted">{dateText(v.date)} · {tr("{0} shares", v.shares)}{v.note ? ` · ${v.note}` : ""}</span></span>
                  <span className="df-price">{money(v.amount_minor, currency)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={tr("Profit distributions")} action={manage ? <Button size="sm" variant="outline" onClick={() => setSheet("distribution")}>{tr("Declare distribution")}</Button> : undefined} flush>
          {(distributions?.data ?? []).length === 0 ? <Empty icon="coin">{tr("No distributions yet.")}</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {distributions!.data.map((d) => (
                <li key={d.id} className="px-4 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span>{tr("Period {0} to {1}", dateText(d.period_from), dateText(d.period_to))}<span className="block text-xs text-muted">{tr("Record date {0}", dateText(d.record_date))} · {d.status === "paid" ? tr("Paid") : tr("Declared, not yet paid")}</span></span>
                    <span className="flex items-center gap-2">
                      <span className="df-price">{money(d.amount_minor, currency)}</span>
                      {manage && d.status === "declared" && <Button size="sm" variant="outline" onClick={() => setPaying({ kind: "distribution", id: d.id, amount: d.amount_minor })}>{tr("Pay")}</Button>}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">{d.payouts.map((p) => `${p.shareholder}: ${money(p.amount_minor, currency)}`).join(" · ")}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Panel title={tr("Commission agreements")} action={manage ? <Button size="sm" variant="outline" onClick={() => setSheet("agreement")}>{tr("New agreement")}</Button> : undefined} flush>
          {(agreements?.data ?? []).length === 0 ? <Empty icon="users">{tr("No commission agreements yet.")}</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {agreements!.data.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span>{a.recipient}<span className="block text-xs text-muted">
                    {a.type === "percent" ? `${pct(a.rate_bp ?? 0)} ${tr("of")} ${tr(TYPE_TEXT[a.basis ?? "revenue"] ?? "")}` : `${money(a.fixed_minor ?? 0, currency)} ${tr("per period")}`}
                    {" · "}{tr("From {0}", dateText(a.starts_on))}{a.ends_on ? ` ${tr("to {0}", dateText(a.ends_on))}` : ""}{a.is_active ? "" : ` · ${tr("Switched off")}`}
                  </span></span>
                  <span className="flex items-center gap-2 text-right">
                    <span className="df-price">{tr("Owed {0}", money(a.outstanding_minor, currency))}</span>
                    {manage && a.is_active && <Button size="sm" variant="outline" onClick={() => setAccruing(a)}>{tr("Accrue period")}</Button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={tr("Commission entries")} flush>
          {(entries?.data ?? []).length === 0 ? <Empty icon="cash">{tr("No commission accrued yet.")}</Empty> : (
            <ul className="divide-y divide-line text-sm">
              {entries!.data.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <span>{e.recipient}<span className="block text-xs text-muted">
                    {tr("Period {0} to {1}", dateText(e.period_from), dateText(e.period_to))}
                    {e.basis_minor !== null ? ` · ${tr("Basis {0}", money(e.basis_minor, currency))}` : ""}
                    {" · "}{e.status === "paid" ? `${tr("Paid")}${e.paid_on ? ` ${dateText(e.paid_on)}` : ""}${e.account ? ` ${tr("from {0}", e.account)}` : ""}` : tr("Owed")}
                  </span></span>
                  <span className="flex items-center gap-2">
                    <span className="df-price">{money(e.amount_minor, currency)}</span>
                    {manage && e.status === "earned" && <Button size="sm" variant="outline" onClick={() => setPaying({ kind: "entry", id: e.id, amount: e.amount_minor })}>{tr("Pay")}</Button>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {ledgerOf && <LedgerSheet holder={ledgerOf} onClose={() => setLedgerOf(null)} />}
      {sheet === "holder" && <HolderSheet onClose={() => setSheet(null)} onDone={() => { setSheet(null); reloadAll(); }} />}
      {sheet === "share" && <ShareSheet holders={holders?.data ?? []} onClose={() => setSheet(null)} onDone={() => { setSheet(null); reloadAll(); }} />}
      {sheet === "investment" && <InvestmentSheet holders={holders?.data ?? []} accounts={activeAccounts} onClose={() => setSheet(null)} onDone={() => { setSheet(null); reloadAll(); }} />}
      {sheet === "distribution" && <DistributionSheet onClose={() => setSheet(null)} onDone={() => { setSheet(null); reloadAll(); }} />}
      {sheet === "agreement" && <AgreementSheet onClose={() => setSheet(null)} onDone={() => { setSheet(null); reloadAll(); }} />}
      {accruing && <AccrueSheet agreement={accruing} onClose={() => setAccruing(null)} onDone={() => { setAccruing(null); reloadAll(); }} />}
      {paying && <PaySheet kind={paying.kind} id={paying.id} amount={paying.amount} currency={currency} accounts={activeAccounts} onClose={() => setPaying(null)} onDone={() => { setPaying(null); reloadAll(); }} />}
    </>
  );
}

function LedgerSheet({ holder, onClose }: { holder: Holder; onClose: () => void }) {
  const [ledger] = useLoad<Ledger>(`/platform/shareholders/${holder.id}/ledger`);
  return (
    <Sheet open onClose={onClose} title={tr("{0}'s shares", holder.name)} side="center">
      {!ledger ? <p className="text-sm text-muted">{tr("Loading…")}</p> : ledger.data.length === 0 ? <p className="text-sm text-muted">{tr("No share records yet.")}</p> : (
        <ul className="divide-y divide-line text-sm">
          {ledger.data.map((r) => (
            <li key={r.id} className="py-2.5">
              <div className="flex justify-between gap-3">
                <span>{tr(LEDGER_TEXT[r.type] ?? r.type)} · {r.counterparty ?? ""}<span className="block text-xs text-muted">{dateText(r.date)}{r.note ? ` · ${r.note}` : ""}</span></span>
                <span className="text-right"><span className="df-price">{r.type === "transfer_out" ? "−" : "+"}{r.shares}</span><span className="block text-xs text-muted">{tr("Held after: {0}", r.held_after)}</span></span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-muted">{tr("Ownership is worked out from these rows only.")}</p>
    </Sheet>
  );
}

function HolderSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ name: "", email: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("Add shareholder")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api("/platform/shareholders", { method: "POST", body: { name: form.name, email: form.email || null } });
        onDone();
      }, tr("Shareholder added")); }}>
        <Field label={tr("Name")} required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label={tr("Email")} type="email" maxLength={160} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Button type="submit" size="lg" loading={busy}>{tr("Add shareholder")}</Button>
      </form>
    </Sheet>
  );
}

function ShareSheet({ holders, onClose, onDone }: { holders: Holder[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ kind: "issue", to: "", from: "", shares: "", date: "", note: "" });
  const { run, busy } = useAction();
  const opts = holders.map((h) => ({ value: String(h.id), label: h.name }));
  const transfer = form.kind === "transfer";
  return (
    <Sheet open onClose={onClose} title={tr("Issue or move shares")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        const common = { shares: Number(form.shares), transacted_on: form.date, note: form.note || null };
        if (transfer) {
          await api("/platform/shareholders/transfers", { method: "POST", body: { ...common, from_shareholder_id: Number(form.from), to_shareholder_id: Number(form.to) } });
        } else {
          await api("/platform/shareholders/issues", { method: "POST", body: { ...common, shareholder_id: Number(form.to) } });
        }
        onDone();
      }, tr("Shares recorded")); }}>
        <Select label={tr("What happened")} value={form.kind} onChange={(v) => setForm({ ...form, kind: v })}
          options={[{ value: "issue", label: tr("Shares issued without cash") }, { value: "transfer", label: tr("Shares moved between holders") }]} />
        {transfer && <Select label={tr("From")} value={form.from} onChange={(v) => setForm({ ...form, from: v })} options={opts} />}
        <Select label={transfer ? tr("To") : tr("Shareholder")} value={form.to} onChange={(v) => setForm({ ...form, to: v })} options={opts} />
        <Field label={tr("Shares")} inputMode="numeric" required value={form.shares} onChange={(e) => setForm({ ...form, shares: e.target.value.replace(/\D/g, "") })} />
        <Field label={tr("Date")} type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Field label={tr("Note")} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.to || !form.shares || !form.date || (transfer && !form.from)}>{tr("Save")}</Button>
      </form>
    </Sheet>
  );
}

function InvestmentSheet({ holders, accounts, onClose, onDone }: { holders: Holder[]; accounts: AccountOption[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ holder: "", account: "", amount: "", shares: "", date: "", note: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("Record investment")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api("/platform/shareholders/investments", { method: "POST", body: {
          shareholder_id: Number(form.holder), account_id: Number(form.account), amount_minor: toMinor(form.amount) ?? 0,
          shares: Number(form.shares), invested_on: form.date, note: form.note || null,
        } });
        onDone();
      }, tr("Investment recorded")); }}>
        <Select label={tr("Shareholder")} value={form.holder} onChange={(v) => setForm({ ...form, holder: v })} options={holders.map((h) => ({ value: String(h.id), label: h.name }))} />
        <Select label={tr("Received into")} value={form.account} onChange={(v) => setForm({ ...form, account: v })} options={accounts.map((a) => ({ value: String(a.id), label: a.name }))} />
        <Field label={tr("Amount")} inputMode="decimal" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <Field label={tr("Shares issued for it")} inputMode="numeric" required value={form.shares} onChange={(e) => setForm({ ...form, shares: e.target.value.replace(/\D/g, "") })} />
        <Field label={tr("Date")} type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Field label={tr("Note")} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.holder || !form.account || !form.amount || !form.shares || !form.date}>{tr("Record investment")}</Button>
      </form>
    </Sheet>
  );
}

function DistributionSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ from: "", to: "", record: "", amount: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("Declare distribution")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api("/platform/shareholders/distributions", { method: "POST", body: { period_from: form.from, period_to: form.to, record_date: form.record, amount_minor: toMinor(form.amount) ?? 0 } });
        onDone();
      }, tr("Distribution declared")); }}>
        <p className="text-xs text-muted">{tr("Shares held on the record date decide each share. The amount cannot exceed the distributable profit.")}</p>
        <Field label={tr("Period from")} type="date" required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        <Field label={tr("Period to")} type="date" required value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        <Field label={tr("Record date")} type="date" required value={form.record} onChange={(e) => setForm({ ...form, record: e.target.value })} />
        <Field label={tr("Amount")} inputMode="decimal" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.from || !form.to || !form.record || !form.amount}>{tr("Declare distribution")}</Button>
      </form>
    </Sheet>
  );
}

function AgreementSheet({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ recipient: "", type: "percent", basis: "revenue", rate: "", fixed: "", starts: "", ends: "" });
  const { run, busy } = useAction();
  const percent = form.type === "percent";
  return (
    <Sheet open onClose={onClose} title={tr("New commission agreement")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api("/platform/commissions/agreements", { method: "POST", body: percent
          ? { recipient: form.recipient, type: "percent", basis: form.basis, rate_bp: Math.round(Number(form.rate) * 100), starts_on: form.starts, ends_on: form.ends || null }
          : { recipient: form.recipient, type: "fixed", fixed_minor: toMinor(form.fixed) ?? 0, starts_on: form.starts, ends_on: form.ends || null } });
        onDone();
      }, tr("Agreement saved")); }}>
        <Field label={tr("Recipient")} required maxLength={120} value={form.recipient} onChange={(e) => setForm({ ...form, recipient: e.target.value })} />
        <Select label={tr("Type")} value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={[{ value: "percent", label: tr("Percentage") }, { value: "fixed", label: tr("Fixed amount per period") }]} />
        {percent && <Select label={tr("Of")} value={form.basis} onChange={(v) => setForm({ ...form, basis: v })} options={[{ value: "revenue", label: tr("Earned revenue") }, { value: "net_profit", label: tr("Net profit") }]} />}
        {percent
          ? <Field label={tr("Rate (%)")} inputMode="decimal" required value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} />
          : <Field label={tr("Amount per period")} inputMode="decimal" required value={form.fixed} onChange={(e) => setForm({ ...form, fixed: e.target.value })} />}
        <Field label={tr("Starts")} type="date" required value={form.starts} onChange={(e) => setForm({ ...form, starts: e.target.value })} />
        <Field label={tr("Ends (optional)")} type="date" value={form.ends} onChange={(e) => setForm({ ...form, ends: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.recipient || !form.starts || (percent ? !form.rate : !form.fixed)}>{tr("Save agreement")}</Button>
      </form>
    </Sheet>
  );
}

function AccrueSheet({ agreement, onClose, onDone }: { agreement: Agreement; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ from: "", to: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open onClose={onClose} title={tr("Accrue commission for {0}", agreement.recipient)} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api(`/platform/commissions/agreements/${agreement.id}/accrue`, { method: "POST", body: { period_from: form.from, period_to: form.to } });
        onDone();
      }, tr("Commission accrued")); }}>
        <p className="text-xs text-muted">{tr("The basis is read from the profit and loss for these days. The period must have ended.")}</p>
        <Field label={tr("Period from")} type="date" required value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} />
        <Field label={tr("Period to")} type="date" required value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.from || !form.to}>{tr("Accrue period")}</Button>
      </form>
    </Sheet>
  );
}

/** Pays a declared distribution or an earned commission from an account. */
function PaySheet({ kind, id, amount, currency, accounts, onClose, onDone }: { kind: "distribution" | "entry"; id: number; amount: number; currency: string; accounts: AccountOption[]; onClose: () => void; onDone: () => void }) {
  const [form, setForm] = useState({ account: "", date: "" });
  const { run, busy } = useAction();
  const path = kind === "distribution" ? `/platform/shareholders/distributions/${id}/pay` : `/platform/commissions/entries/${id}/pay`;
  return (
    <Sheet open onClose={onClose} title={kind === "distribution" ? tr("Pay distribution") : tr("Pay commission")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api(path, { method: "POST", body: { account_id: Number(form.account), paid_on: form.date } });
        onDone();
      }, tr("Payment recorded")); }}>
        <p className="text-sm">{money(amount, currency)}</p>
        <Select label={tr("Paid from")} value={form.account} onChange={(v) => setForm({ ...form, account: v })} options={accounts.map((a) => ({ value: String(a.id), label: a.name }))} />
        <Field label={tr("Date paid")} type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.account || !form.date}>{tr("Record payment")}</Button>
      </form>
    </Sheet>
  );
}
