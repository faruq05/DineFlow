import { localeFor, tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, Field, Select, Switch } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, today, useAction, useLoad } from "../kit";

interface FollowUp { enabled: boolean; after_days: number; percent: number; valid_days: number }
interface Coupon { code: string; kind: "percent" | "amount"; value: number; source: string; expires_at: string; status: "active" | "used" | "expired" }
interface Data { follow_up: FollowUp; subscribers: number; coupons: Coupon[] }

/** A percentage is stored in basis points and an amount in minor units, so both are typed as ordinary numbers. */
const worth = (c: Coupon) => (c.kind === "percent" ? `${c.value / 100}%` : formatMoney(c.value));

export function Coupons() {
  const [data, reload] = useLoad<Data>("/dashboard/marketing", 30000);
  return (
    <section>
      <PageHeader title={tr("Coupons and follow-up")} subtitle={tr("Single-use discounts, and a thank-you email after a visit")} />
      {!data ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)] xl:items-start">
          <div className="grid gap-4">
            <FollowUpCard settings={data.follow_up} subscribers={data.subscribers} reload={reload} />
            <NewCoupon reload={reload} />
          </div>
          <CouponList coupons={data.coupons} reload={reload} />
        </div>
      )}
    </section>
  );
}

function FollowUpCard({ settings, subscribers, reload }: { settings: FollowUp; subscribers: number; reload: () => Promise<unknown> }) {
  const [enabled, setEnabled] = useState(settings.enabled);
  const [f, setF] = useState({ after_days: String(settings.after_days), percent: String(settings.percent), valid_days: String(settings.valid_days) });
  const { run, busy } = useAction();
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value })) });
  function save(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api("/dashboard/follow-up", { method: "PATCH", body: { enabled, after_days: Number(f.after_days), percent: Number(f.percent), valid_days: Number(f.valid_days) } });
      await reload();
    }, "Follow-up saved");
  }
  const send = () => void run(async () => {
    const r = await api<{ data: { sent: number } }>("/dashboard/follow-up/send", { method: "POST" });
    await reload();
    window.alert(tr("{0} email(s) sent", r.data.sent));
  });
  return (
    <Card className="p-5">
      <form onSubmit={save} className="grid gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg">{tr("Follow-up email")}</h2>
          <Switch label={tr("Send follow-up emails")} checked={enabled} onChange={setEnabled} />
        </div>
        <p className="text-xs text-muted">{tr("Only guests who ticked the offers box get it. {0} so far.", subscribers)}</p>
        <Field label={tr("Days after the visit")} type="number" min={1} max={365} required {...bind("after_days")} />
        <Field label={tr("Discount (%)")} type="number" min={1} max={100} required {...bind("percent")} />
        <Field label={tr("Coupon valid for (days)")} type="number" min={1} max={365} required {...bind("valid_days")} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>{tr("Save follow-up")}</Button>
          <Button type="button" variant="outline" disabled={busy || !settings.enabled} onClick={send}>{tr("Send what is due now")}</Button>
        </div>
      </form>
    </Card>
  );
}

function NewCoupon({ reload }: { reload: () => Promise<unknown> }) {
  const [kind, setKind] = useState<"percent" | "amount">("percent");
  const [value, setValue] = useState("10");
  const [code, setCode] = useState("");
  const [expires, setExpires] = useState(() => new Date(Date.now() + 30 * 864e5).toLocaleDateString("en-CA"));
  const { run, busy } = useAction();
  function add(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api("/dashboard/coupons", { method: "POST", body: { code: code.trim() || null, kind, value: Math.round(Number(value) * 100), expires_on: expires } });
      setCode("");
      await reload();
    }, "Coupon created");
  }
  return (
    <Card className="p-5">
      <form onSubmit={add} className="grid gap-3">
        <h2 className="text-lg">{tr("New coupon")}</h2>
        <Select label={tr("Type")} value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: "percent", label: tr("Percentage off") }, { value: "amount", label: tr("Amount off") }]} />
        <Field label={kind === "percent" ? tr("Discount (%)") : tr("Discount amount")} type="number" min={0.01} max={kind === "percent" ? 100 : 1000000} step="0.01" required value={value} onChange={(e) => setValue(e.target.value)} />
        <Field label={tr("Code (leave empty to make one)")} maxLength={20} pattern="[A-Za-z0-9]{4,20}" value={code} onChange={(e) => setCode(e.target.value)} />
        <Field label={tr("Last day")} type="date" min={today()} required value={expires} onChange={(e) => setExpires(e.target.value)} />
        <Button type="submit" loading={busy}>{tr("Create coupon")}</Button>
      </form>
    </Card>
  );
}

function CouponList({ coupons, reload }: { coupons: Coupon[]; reload: () => Promise<unknown> }) {
  const { run, busy } = useAction();
  if (coupons.length === 0) return <Empty icon="coin">{tr("No coupons yet.")}</Empty>;
  const remove = (code: string) => {
    if (!window.confirm(tr("Delete coupon {0}?", code))) return;
    void run(async () => { await api(`/dashboard/coupons/${code}`, { method: "DELETE" }); await reload(); }, "Coupon deleted");
  };
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-line">
        {coupons.map((c) => (
          <li key={c.code} aria-label={c.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="font-mono font-semibold">{c.code}</span>
            <span className="df-price">{worth(c)}</span>
            <span className="text-muted">{tr("until {0}", new Date(c.expires_at).toLocaleDateString(localeFor(), { dateStyle: "medium" }))}</span>
            {c.source === "follow_up" && <Badge>{tr("Follow-up")}</Badge>}
            <span className="ml-auto flex items-center gap-2">
              <Badge tone={c.status === "active" ? "success" : c.status === "used" ? "neutral" : "warning"}>{tr(c.status)}</Badge>
              {c.status !== "used" && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => remove(c.code)}>{tr("Delete")}</Button>}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
