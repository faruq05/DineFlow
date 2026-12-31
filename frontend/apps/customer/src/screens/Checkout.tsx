import { tr } from "@dineflow/i18n";
import { useEffect, useRef, useState } from "react";
import { formatMoney, type Totals } from "@dineflow/mocks";
import { Button, Field, Icon, cx, useToast } from "@dineflow/ui";
import { api, ApiError, newKey, store } from "../api";
import { useCart } from "../cart";
import { useMenu } from "../data";
import type { DinerOrder, Orders } from "../orders";
import { BillRows, BottomBar, TopBar, useTableLabel } from "../parts";
import { FoodVisual } from "../FoodVisual";

/** Screen 5: details, then confirm. Paying comes after the food is served. */
export function Checkout({ orders, onBack, onDone }: { orders: Orders; onBack: () => void; onDone: () => void }) {
  const cart = useCart();
  const { token, otpRequired } = useMenu();
  // Set when the server asks for a code after all (switched on while this page was open).
  const [codeAsked, setCodeAsked] = useState(false);
  const otp = otpRequired || codeAsked;
  const table = useTableLabel();
  const toast = useToast();
  const [name, setName] = useState(cart.dinerName);
  // A verified number is remembered for as long as the server accepts it, so ordering more needs no new code.
  const remembered = `dineflow.verified.${token}`;
  const [kept] = useState(() => {
    const v = store.get<{ phone: string; token: string; at: number } | null>(remembered, null);
    return v && Date.now() - v.at < 29 * 60 * 1000 ? v : null;
  });
  // Ordering more should not mean typing the number again, with or without a code.
  const phoneKey = `dineflow.phone.${token}`;
  const [phone, setPhone] = useState(() => kept?.phone ?? store.get<string>(phoneKey, ""));
  const [code, setCode] = useState("");
  const [sent, setSent] = useState<{ phone: string; mock?: string } | null>(null);
  const [verified, setVerified] = useState<{ phone: string; token: string } | null>(kept);
  const [busy, setBusy] = useState(false);
  const [coupon, setCoupon] = useState("");
  const [applied, setApplied] = useState<{ code: string; totals: Totals } | null>(null);
  const [couponErr, setCouponErr] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState<{ name?: string; phone?: string; email?: string; form?: string }>({});
  const attempt = useRef<{ sig: string; key: string }>(undefined);
  const digits = phone.replace(/[\s-]/g, "").replace(/^\+?88(?=01)/, "");
  const codeNeeded = otp && sent?.phone === digits && verified?.phone !== digits;
  const lines = cart.lines.filter((l) => l.available);
  const steps = otp ? ["Details", "Verify", "Confirm"] : ["Details", "Confirm"];
  const step = !otp ? 0 : verified?.phone === digits ? 2 : codeNeeded ? 1 : 0;
  // The server prices the coupon; a changed basket makes the shown figure stale, so it is checked again.
  const basket = JSON.stringify(lines.map((l) => [l.item.id, l.qty, l.choices]));
  useEffect(() => { setApplied(null); }, [basket]);

  async function applyCoupon() {
    const code = coupon.trim().toUpperCase();
    setCouponErr("");
    if (!code) return;
    try {
      const r = await api<{ totals: Totals }>(`/t/${token}/quote`, { method: "POST", body: { coupon: code, lines: lines.map((l) => ({ item_id: l.item.id, qty: l.qty, choices: l.choices })) } });
      setApplied({ code, totals: r.totals });
    } catch (x) {
      setApplied(null);
      setCouponErr((x as Error).message);
    }
  }

  async function submit(verification?: string) {
    const payload = lines.map((l) => ({ item_id: l.item.id, qty: l.qty, choices: l.choices, note: l.note || null }));
    const ids = lines.map((l) => l.key);
    const sig = JSON.stringify([payload, ids, digits, applied?.code]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: newKey() };
    const r = await api<{ order: DinerOrder; track_token: string }>(`/t/${token}/orders`, {
      method: "POST",
      headers: { "Idempotency-Key": attempt.current.key },
      body: {
        name: name.trim(), phone: digits, verification_token: verification, lines: payload, cart_line_ids: ids,
        coupon: applied?.code, email: consent ? email.trim() : undefined, consent,
      },
    });
    store.set(phoneKey, digits);
    orders.addOrder(r.order, r.track_token);
    attempt.current = undefined;
    cart.clear();
    toast(tr("Order sent to the restaurant"));
    onDone();
  }

  async function go() {
    const e: typeof err = {};
    if (!name.trim()) e.name = tr("Please enter your name");
    if (!/^01[3-9]\d{8}$/.test(digits)) e.phone = tr("Enter a valid Bangladesh mobile number");
    if (consent && !/^\S+@\S+\.\S+$/.test(email.trim())) e.email = tr("Enter your email, or untick the offers box");
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); // locks the button against double submit
    cart.setDinerName(name.trim());
    try {
      if (!otp) {
        await submit();
      } else if (verified?.phone === digits) {
        await submit(verified.token);
      } else if (sent?.phone !== digits) {
        const r = await api<{ mock_code?: string }>(`/t/${token}/otp`, { method: "POST", body: { phone: digits } });
        setSent({ phone: digits, mock: r.mock_code });
      } else {
        const r = await api<{ verification_token: string }>(`/t/${token}/otp/verify`, { method: "POST", body: { phone: digits, code: code.trim() } });
        setVerified({ phone: digits, token: r.verification_token });
        store.set(remembered, { phone: digits, token: r.verification_token, at: Date.now() });
        await submit(r.verification_token);
      }
    } catch (x) {
      if (x instanceof ApiError && x.status === 403) { setCodeAsked(true); setVerified(null); setSent(null); store.set(remembered, null); }
      if (x instanceof ApiError && x.status === 409) cart.refresh();
      setErr({ form: (x as Error).message });
    } finally {
      setBusy(false);
    }
  }

  const label = codeNeeded ? tr("Verify and confirm order")
    : otp && verified?.phone !== digits ? tr("Send verification code")
    : tr("Confirm order");

  return (
    <div className="pb-28">
      <TopBar title={tr("Review and confirm")} subtitle={table} onBack={onBack} />
      <main className="mx-auto grid max-w-6xl gap-4 px-4 py-4 lg:grid-cols-[1fr_26rem] lg:items-start lg:gap-8 lg:px-8 lg:py-6">
        <div className="grid gap-4">
          <ol aria-label={tr("Checkout steps")} className="df-card flex items-center gap-2 p-3 text-xs sm:text-sm">
            {steps.map((name, n) => (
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
            hint={otp ? tr("We check your number with a one-time code.") : undefined} />
          <Field label={tr("Email (optional)")} type="email" autoComplete="email" maxLength={160} value={email} onChange={(e) => setEmail(e.target.value)} error={err.email} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            {tr("Email me offers and coupons from this restaurant. I can stop them any time.")}
          </label>
          {codeNeeded && (
            <Field label={tr("6-digit code")} inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)}
              hint={sent?.mock ? tr("Test mode: no SMS is sent. Your code is {0}.", sent.mock) : tr("Check your messages.")} />
          )}
          {otp && verified?.phone === digits && <p className="inline-flex items-center gap-1.5 text-sm text-success"><Icon name="check" size={16} />{tr("Number verified")}</p>}
          </section>
          <p className="df-card flex items-center gap-3 p-4 text-sm"><Icon name="cash" />{tr("You pay after your food is served. You can order more until then.")}</p>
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
            <BillRows totals={applied?.totals ?? cart.totals} format={formatMoney} />
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1"><Field label={tr("Coupon code")} maxLength={20} autoCapitalize="characters" value={coupon}
                onChange={(e) => { setCoupon(e.target.value); setApplied(null); setCouponErr(""); }} error={couponErr || undefined} /></div>
              <Button type="button" variant="outline" disabled={!coupon.trim() || lines.length === 0} onClick={() => void applyCoupon()}>{tr("Apply")}</Button>
            </div>
            {applied && <p role="status" className="text-sm text-success">{tr("Coupon {0} applied", applied.code)}</p>}
            {coupon.trim() && !applied && !couponErr && <p className="text-xs text-muted">{tr("Tap Apply to use this code.")}</p>}
          </section>
          {err.form && <p role="alert" className="text-sm text-danger">{err.form}</p>}
          <div className="hidden lg:block"><Button size="lg" block loading={busy} disabled={lines.length === 0} onClick={go}>{label}</Button></div>
        </div>
      </main>
      <BottomBar className="lg:hidden">
        <Button size="lg" block loading={busy} disabled={lines.length === 0} onClick={go}>{label}</Button>
      </BottomBar>
    </div>
  );
}
