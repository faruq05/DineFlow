import { tr } from "@dineflow/i18n";
import { useRef, useState } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Button, Field, Icon, cx, useToast, type IconName } from "@dineflow/ui";
import { api, ApiError, newKey } from "../api";
import { useCart } from "../cart";
import { useMenu } from "../data";
import type { DinerOrder, Orders } from "../orders";
import { BillRows, BottomBar, TopBar, useTableLabel } from "../parts";
import { FoodVisual } from "../FoodVisual";
import { PaymentDialog } from "../PaymentDialog";

type Method = "online" | "cash";

/** Screen 5: details, bill and how to pay. */
export function Checkout({ orders, onBack, onDone }: { orders: Orders; onBack: () => void; onDone: () => void }) {
  const cart = useCart();
  const { token, testPayments, onlinePayments } = useMenu();
  const table = useTableLabel();
  const toast = useToast();
  const [name, setName] = useState(cart.dinerName);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [sent, setSent] = useState<{ phone: string; mock?: string } | null>(null);
  const [verified, setVerified] = useState<{ phone: string; token: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ name?: string; phone?: string; form?: string }>({});
  const [paying, setPaying] = useState<{ id: string; amount: number; order: { id: string; track: string } } | null>(null);
  const attempt = useRef<{ sig: string; key: string }>(undefined);
  const digits = phone.replace(/[\s-]/g, "").replace(/^\+?88(?=01)/, "");
  const codeNeeded = sent?.phone === digits && verified?.phone !== digits;
  const lines = cart.lines.filter((l) => l.available);
  const step = verified?.phone === digits ? 2 : codeNeeded ? 1 : 0;

  async function submit(verification: string) {
    const payload = lines.map((l) => ({ item_id: l.item.id, qty: l.qty, choices: l.choices, note: l.note || null }));
    const ids = lines.map((l) => l.key);
    const sig = JSON.stringify([payload, ids, digits]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: newKey() };
    const r = await api<{ order: DinerOrder; track_token: string }>(`/t/${token}/orders`, {
      method: "POST",
      headers: { "Idempotency-Key": attempt.current.key },
      body: { name: name.trim(), phone: digits, verification_token: verification, lines: payload, cart_line_ids: ids },
    });
    orders.addOrder(r.order, r.track_token);
    attempt.current = undefined;
    cart.clear();
    if (method === "online") {
      const saved = { id: r.order.id, track: r.track_token };
      try {
        const payment = await orders.startPayment(saved);
        setPaying({ ...payment, order: saved });
      } catch {
        toast(tr("Order placed. Payment did not start, you can pay from the order screen."));
        onDone();
      }
    } else {
      toast(tr("Order sent to the kitchen"));
      onDone();
    }
  }

  async function go() {
    const e: typeof err = {};
    if (!name.trim()) e.name = tr("Please enter your name");
    if (!/^01[3-9]\d{8}$/.test(digits)) e.phone = tr("Enter a valid Bangladesh mobile number");
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); // locks the button against double submit
    cart.setDinerName(name.trim());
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
      if (x instanceof ApiError && x.status === 409) cart.refresh();
      setErr({ form: (x as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const label = !token ? tr("Scan a table QR to order")
    : codeNeeded ? tr("Verify and place order")
    : verified?.phone !== digits ? tr("Send verification code")
    : method === "online" ? tr("Pay {0} online", formatMoney(cart.totals.total)) : tr("Place order · pay cash");

  return (
    <div className="pb-28">
      <TopBar title={tr("Billing and checkout")} subtitle={table} onBack={onBack} />
      <main className="mx-auto grid max-w-6xl gap-4 px-4 py-4 lg:grid-cols-[1fr_26rem] lg:items-start lg:gap-8 lg:px-8 lg:py-6">
        <div className="grid gap-4">
          <ol aria-label={tr("Checkout steps")} className="df-card flex items-center gap-2 p-3 text-xs sm:text-sm">
            {["Details", "Verify", "Kitchen"].map((name, n) => (
              <li key={name} aria-current={n === step ? "step" : undefined} className="flex min-w-0 flex-1 items-center gap-2">
                <span className={cx("grid size-7 shrink-0 place-items-center rounded-full font-mono text-xs", n <= step ? "bg-primary text-primary-fg" : "border border-line text-muted")}>{n + 1}</span>
                <span className={cx("truncate", n === step ? "font-semibold" : "text-muted")}>{tr(name)}</span>
              </li>
            ))}
          </ol>
          <section className="df-card grid gap-4 p-5">
          <h2 className="text-lg">{tr("Your details")}</h2>
          <Field label={tr("Full name")} autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} error={err.name} />
          <Field label={tr("Mobile number")} inputMode="tel" autoComplete="tel" placeholder={tr("01XXXXXXXXX")} value={phone} onChange={(e) => setPhone(e.target.value)} error={err.phone}
            hint={tr("We check your number with a one-time code.")} />
          {codeNeeded && (
            <Field label={tr("6-digit code")} inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)}
              hint={sent?.mock ? tr("Test mode: no SMS is sent. Your code is {0}.", sent.mock) : tr("Check your messages.")} />
          )}
          {verified?.phone === digits && <p className="inline-flex items-center gap-1.5 text-sm text-success"><Icon name="check" size={16} />{tr("Number verified")}</p>}
          </section>
          <fieldset className="df-card p-5">
            <legend className="float-left mb-3 w-full font-display text-lg font-bold">{tr("How would you like to pay?")}</legend>
            <div className="clear-both grid gap-2 sm:grid-cols-2">
              {onlinePayments && (
                <PayChoice value="online" picked={method} onPick={setMethod} icon="card" title={tr("Pay online")}
                  detail={testPayments ? tr("Test payment for now: no money moves") : tr("Card, mobile wallet or bank")} />
              )}
              <PayChoice value="cash" picked={method} onPick={setMethod} icon="cash" title={tr("Pay with cash")} detail={tr("Pay your server at the table")} />
            </div>
          </fieldset>
        </div>

        <div className="grid gap-4 lg:sticky lg:top-24">
          <section className="df-card grid gap-3 p-5">
            <h2 className="text-lg">{tr("Bill summary")}</h2>
            <ul className="grid gap-2 border-b border-line pb-3">
              {lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 text-sm">
                  <FoodVisual item={l.item} size="sm" className="size-11 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1 truncate">{l.qty}× {l.item.name}</span>
                  <span className="df-price">{formatMoney(l.unit * l.qty)}</span>
                </li>
              ))}
            </ul>
            <BillRows totals={cart.totals} format={formatMoney} />
          </section>
          {err.form && <p role="alert" className="text-sm text-danger">{err.form}</p>}
          <div className="hidden lg:block"><Button size="lg" block loading={busy} disabled={!token || lines.length === 0} onClick={go}>{label}</Button></div>
        </div>
      </main>
      <BottomBar className="lg:hidden">
        <Button size="lg" block loading={busy} disabled={!token || lines.length === 0} onClick={go}>{label}</Button>
      </BottomBar>
      <PaymentDialog payment={paying} onClose={() => { setPaying(null); onDone(); }}
        onResult={async (outcome) => {
          if (!paying) return;
          try {
            await orders.confirmPayment(paying.order, paying.id, outcome);
            toast(outcome === "success" ? tr("Payment received") : tr("Payment declined. You can try again."));
          } catch (x) {
            toast((x as Error).message);
          }
          setPaying(null);
          onDone();
        }} />
    </div>
  );
}

function PayChoice({ value, picked, onPick, icon, title, detail }: { value: Method; picked: Method; onPick: (m: Method) => void; icon: IconName; title: string; detail: string }) {
  const on = picked === value;
  return (
    <label className={cx("flex cursor-pointer items-center gap-3 rounded-md border p-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary", on ? "border-primary bg-primary/10" : "border-line hover:border-primary/60")}>
      <input type="radio" name="pay" checked={on} onChange={() => onPick(value)} className="size-4 accent-[var(--df-primary)]" />
      <Icon name={icon} className={on ? "text-primary" : "text-muted"} />
      <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-xs text-muted">{detail}</span></span>
    </label>
  );
}
