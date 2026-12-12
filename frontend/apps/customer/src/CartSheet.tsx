import { useEffect, useRef, useState } from "react";
import { Button, Field, Quantity, Sheet } from "@dineflow/ui";
import { estimateTotals, formatMoney, orderFlow, type OrderStatus } from "@dineflow/mocks";
import { useCart } from "./cart";

export interface Placed { number: string; status: OrderStatus }

export function CartSheet({ open, onClose, placed, setPlaced }: {
  open: boolean; onClose: () => void; placed: Placed | null; setPlaced: (p: Placed | null) => void;
}) {
  const { lines, setQty, clear, subtotal } = useCart();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ name?: string; phone?: string }>({});
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => () => clearInterval(timer.current), []);
  const t = estimateTotals(subtotal);

  function place() {
    const e: typeof err = {};
    if (!name.trim()) e.name = "Please enter your name";
    if (!/^(\+?88)?01[3-9]\d{8}$/.test(phone.replace(/\s|-/g, ""))) e.phone = "Enter a valid Bangladesh mobile number";
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); // locks the button against double submit
    setTimeout(() => {
      const number = `#${1043 + Math.floor(Math.random() * 50)}`;
      setPlaced({ number, status: "New" });
      clear();
      setBusy(false);
      // Mock live tracking. The real build polls /api/v1.
      let i = 0;
      clearInterval(timer.current);
      timer.current = setInterval(() => {
        i += 1;
        const next = orderFlow[i];
        if (!next || next === "Completed") return clearInterval(timer.current);
        setPlaced({ number, status: next });
      }, 4000);
    }, 700);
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
          <Button size="lg" loading={busy} onClick={place}>Place order</Button>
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
              hint="Mock phone check for now. NEEDS CREDENTIALS for real SMS." />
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
  return (
    <div>
      <p className="mb-4 text-sm text-muted">Order {placed.number} · updates live</p>
      <ol className="grid gap-0" aria-label="Order progress">
        {orderFlow.slice(0, 5).map((s, i) => {
          const done = i < idx, current = i === idx;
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
