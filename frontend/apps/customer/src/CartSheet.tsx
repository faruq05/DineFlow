import { useEffect, useRef, useState } from "react";
import { Button, Field, Quantity, Sheet } from "@dineflow/ui";
import { estimateTotals, formatMoney, orderFlow, type OrderStatus } from "@dineflow/mocks";
import { api, ApiError } from "./api";
import { useCart } from "./cart";
import { useMenu } from "./data";

/** crypto.randomUUID needs https; phones on a LAN use http during testing. */
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

export interface Placed { number: string; status: OrderStatus; id?: string; track?: string }

interface Totals { subtotal: number; service: number; tax: number; total: number }

export function CartSheet({ open, onClose, placed, setPlaced }: {
  open: boolean; onClose: () => void; placed: Placed | null; setPlaced: (p: Placed | null) => void;
}) {
  const { lines, setQty, clear, subtotal } = useCart();
  const { token } = useMenu();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ phone: string; mock?: string } | null>(null);
  const [verified, setVerified] = useState<{ phone: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ name?: string; phone?: string; code?: string; form?: string }>({});
  const [quote, setQuote] = useState<{ sig: string; totals: Totals } | null>(null);
  const attempt = useRef<{ sig: string; key: string }>(undefined);

  const payload = lines.map((l) => ({ item_id: l.item.id, qty: l.qty, choices: l.choices, note: l.note || null }));
  const sig = JSON.stringify(payload);
  const digits = phone.replace(/[\s-]/g, "").replace(/^\+?88(?=01)/, "");

  // The restaurant's server prices the cart; the local estimate only fills the gap while it loads.
  useEffect(() => {
    if (!token || !open || sig === "[]") return;
    api<{ totals: { subtotal: number; service_charge: number; tax: number; total: number } }>(`/t/${token}/quote`, { method: "POST", body: { lines: JSON.parse(sig) } })
      .then((r) => { setQuote({ sig, totals: { ...r.totals, service: r.totals.service_charge } }); setErr({}); })
      .catch((e: Error) => setErr({ form: e.message }));
  }, [token, open, sig]);
  const t = quote?.sig === sig ? quote.totals : estimateTotals(subtotal);

  async function submit(verification: string) {
    const who = JSON.stringify([sig, digits]);
    if (attempt.current?.sig !== who) attempt.current = { sig: who, key: newKey() };
    const r = await api<{ order: { id: string; number: string; status: OrderStatus }; track_token: string }>(`/t/${token}/orders`, {
      method: "POST",
      headers: { "Idempotency-Key": attempt.current.key },
      body: { name: name.trim(), phone: digits, verification_token: verification, lines: payload },
    });
    setPlaced({ id: r.order.id, number: r.order.number, status: r.order.status, track: r.track_token });
    attempt.current = undefined;
    setSent(null);
    setCode("");
    clear();
  }

  async function place() {
    const e: typeof err = {};
    if (!name.trim()) e.name = "Please enter your name";
    if (!/^01[3-9]\d{8}$/.test(digits)) e.phone = "Enter a valid Bangladesh mobile number";
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); // locks the button against double submit
    try {
      if (verified?.phone === digits) {
        await submit(verified.token);
      } else if (sent?.phone !== digits) {
        const r = await api<{ mock_code?: string }>(`/t/${token}/otp`, { method: "POST", body: { phone: digits } });
        setSent({ phone: digits, mock: r.mock_code });
      } else {
        const r = await api<{ verification_token: string }>(`/t/${token}/otp/verify`, { method: "POST", body: { phone: digits, code: code.trim() } });
        setVerified({ phone: digits, token: r.verification_token });
        await submit(r.verification_token);
      }
    } catch (x) {
      if (x instanceof ApiError && x.status === 403) { setVerified(null); setSent(null); }
      setErr({ form: (x as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const showTracker = !!placed && lines.length === 0;
  return (
    <Sheet open={open} onClose={onClose} title={showTracker ? "Your order" : "Your cart"}
      footer={lines.length > 0 && (
        <div className="grid gap-3">
          <dl className="grid gap-1 text-sm">
            <Row k="Subtotal" v={formatMoney(t.subtotal)} />
            <Row k="Service charge" v={formatMoney(t.service)} />
            <Row k="Tax" v={formatMoney(t.tax)} />
            <Row k="Estimated total" v={formatMoney(t.total)} strong />
          </dl>
          <p className="text-xs text-muted">Pay at the restaurant. The final total is confirmed by the restaurant.</p>
          {err.form && <p role="alert" className="text-xs text-danger">{err.form}</p>}
          {token
            ? <Button size="lg" loading={busy} onClick={place}>{verified?.phone === digits ? "Place order" : sent?.phone === digits ? "Verify and place order" : "Send code"}</Button>
            : <p role="status" className="text-center text-sm font-medium">Demo menu. Scan your table’s QR code to order.</p>}
        </div>
      )}>
      {lines.length === 0 && !placed && <p className="py-10 text-center text-sm text-muted">Your cart is empty. Add something tasty.</p>}
      {showTracker && <Tracker placed={placed} />}
      {lines.length > 0 && (
        <div className="grid gap-4">
          <ul className="grid gap-3">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span aria-hidden className="grid size-11 place-items-center rounded-md bg-primary/10 text-2xl">{l.item.emoji}</span>
                  <div>
                    <p className="text-sm font-medium">{l.item.name}</p>
                    {l.note && <p className="text-xs text-muted">“{l.note}”</p>}
                    <p className="text-xs text-muted">{formatMoney(l.unit * l.qty)}</p>
                  </div>
                </div>
                <Quantity label={l.item.name} value={l.qty} onChange={(n) => setQty(l.key, n)} />
              </li>
            ))}
          </ul>
          <div className="grid gap-3 border-t border-[var(--df-glass-line)] pt-4">
            <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} error={err.name} autoComplete="name" />
            <Field label="Mobile number" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={err.phone} autoComplete="tel"
              hint="We check your number with a one-time code." />
            {sent?.phone === digits && verified?.phone !== digits && (
              <Field label="6-digit code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code"
                hint={sent.mock ? `Test mode: no SMS is sent. Your code is ${sent.mock}.` : "Check your messages."} />
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? "text-base font-semibold" : "text-muted"}`}><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>;
}

function Tracker({ placed }: { placed: Placed }) {
  const idx = orderFlow.indexOf(placed.status);
  if (placed.status === "Cancelled") return <p role="alert" className="py-10 text-center text-sm">Order {placed.number} was cancelled. Please speak to the staff.</p>;
  return (
    <div>
      <p className="mb-4 text-sm text-muted">Order {placed.number} · updates live</p>
      <ol className="grid gap-0" aria-label="Order progress">
        {orderFlow.slice(0, 5).map((s, i) => {
          const done = i < idx || placed.status === "Completed", current = i === idx;
          return (
            <li key={s} aria-current={current ? "step" : undefined} className="flex items-center gap-3 py-2">
              <span className={`grid size-7 place-items-center rounded-full text-xs transition ${done ? "bg-success text-white" : current ? "bg-primary text-primary-fg ring-4 ring-primary/20" : "bg-fg/10 text-muted"}`}>{done ? "✓" : i + 1}</span>
              <span className={current ? "font-semibold" : done ? "" : "text-muted"}>{s}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
