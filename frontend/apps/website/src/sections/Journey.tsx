import { useEffect, useRef, useState } from "react";
import { calm } from "../motion";
import { GuestView, Phone, StaffView, type GuestScreen, type StaffScreen } from "../screens";
import { DemoTag, Icon, cx, tabKeys } from "../ui";

interface Step<S> { title: string; text: string; screen: S; note?: string }
export const GUEST: Step<GuestScreen>[] = [
  { title: "Scan the table QR code", text: "Every table has its own code. The phone's camera opens the menu, already matched to that table.", screen: "scan" },
  { title: "Open the digital menu", text: "The restaurant's own menu, colours and photos open in the browser, in English or Bangla. There is no app to install.", screen: "menu" },
  { title: "Explore dishes", text: "Guests browse by category and see photos, prices, spice level, ingredients and allergens where the restaurant has added them. Sold-out dishes are marked.", screen: "menu" },
  { title: "Ask the AI dining assistant", text: "Guests can ask in their own words. Answers come from this restaurant's menu, and dishes go into the cart when the guest asks for them.", screen: "ai", note: "Optional" },
  { title: "Select and customise", text: "Choose a size, add extras and leave a note for the kitchen.", screen: "dish" },
  { title: "Review the cart", text: "The whole table can add dishes from their own phones. Charges and the total are shown before anything is sent.", screen: "cart" },
  { title: "Add guest details", text: "A name and a mobile number, so staff know whose order it is. No account is needed.", screen: "details" },
  { title: "Confirm with a one-time code", text: "Restaurants that want an extra check can turn on a 6-digit SMS code before the first order.", screen: "code", note: "Set per restaurant" },
  { title: "Submit the order", text: "The order goes straight to the restaurant's order board with the table, dishes and notes.", screen: "sent" },
  { title: "Follow the status", text: "Each dish shows whether it is waiting, being prepared, ready or served. Guests can call a server or order more at any time.", screen: "track" },
  { title: "Finish and pay", text: "Once everything is served, the table gets one bill. Pay by cash or card, or online if the restaurant offers it. A receipt can be emailed.", screen: "bill" },
];
export const RESTAURANT: Step<StaffScreen>[] = [
  { title: "Join DineFlow", text: "After a demo, DineFlow sets up your restaurant and emails the owner a link to choose a password.", screen: "invite" },
  { title: "Activate a subscription", text: "Pick a plan with us. We issue an invoice, and the plan starts when it is paid.", screen: "plan" },
  { title: "Configure the restaurant", text: "Add your name, address, hours and language, then match the guest menu to your brand.", screen: "settings" },
  { title: "Build the menu", text: "Create categories and dishes with photos, sizes, extras, ingredients and allergens. Mark a dish sold out with one switch.", screen: "menu" },
  { title: "Set up tables and QR codes", text: "Add your tables and print a code for each. If a code is lost or copied, replace it and the old one stops working.", screen: "qr" },
  { title: "Add staff and roles", text: "Give each person a waiter or kitchen account. On a shared tablet they can sign in with a PIN.", screen: "staff" },
  { title: "Configure billing", text: "Enter your VAT, service charge and supplementary duty where they apply. Every bill follows those rules.", screen: "charges" },
  { title: "Receive orders", text: "New orders appear on the board with the table number and notes. Staff accept them, or take an order for a guest without a phone.", screen: "incoming" },
  { title: "Prepare in the kitchen", text: "The kitchen display lists what to cook. Dishes move from pending to preparing to ready, one at a time if needed.", screen: "kitchen" },
  { title: "Coordinate the floor", text: "Waiters see what is ready to serve and which tables have asked for a server or the bill.", screen: "ready" },
  { title: "Complete and bill", text: "When every dish is served, take the payment and close the table. The bill is fixed and the table is free again.", screen: "settle" },
];

/** Two journeys told by scrolling: the picture stays while the steps pass. On a phone the picture sits above one step at a time. */
export function Journey() {
  const [side, setSide] = useState<"guest" | "restaurant">("guest");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const steps = side === "guest" ? GUEST : RESTAURANT;
  const step = steps[at]!;

  // On wide screens the step nearest the middle of the window is the active one.
  useEffect(() => {
    const items = list.current?.children;
    if (!items || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((all) => all.forEach((e) => { if (e.isIntersecting) setAt(Number((e.target as HTMLElement).dataset.n)); }), { rootMargin: "-48% 0px -48% 0px" });
    [...items].forEach((i) => io.observe(i));
    return () => io.disconnect();
  }, [side]);

  const jump = (n: number) => {
    setAt(n);
    list.current?.children[n]?.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
  };
  const pick = (s: "guest" | "restaurant") => { setSide(s); setAt(0); };
  const visual = side === "guest"
    ? <Phone><div key={step.screen} className="h-full"><GuestView screen={step.screen as GuestScreen} /></div></Phone>
    : <StaffView screen={step.screen as StaffScreen} />;

  return (
    <div>
      <div role="tablist" aria-label="Choose a journey" className="mx-auto mb-10 flex w-fit rounded-full border border-beige bg-soft p-1.5 lg:mx-0">
        {(["guest", "restaurant"] as const).map((s, i) => (
          <button key={s} role="tab" id={`tab-${s}`} type="button" aria-selected={side === s} aria-controls="journey-panel" tabIndex={side === s ? 0 : -1} onClick={() => pick(s)} onKeyDown={(e) => tabKeys(e, i, 2, (n) => pick(n ? "restaurant" : "guest"))}
            className={cx("min-h-11 rounded-full px-5 text-sm font-semibold transition-colors duration-300 sm:px-7", side === s ? "bg-ink text-ivory" : "hover:text-deep")}>{s === "guest" ? "Guest journey" : "Restaurant journey"}</button>
        ))}
      </div>

      <div id="journey-panel" role="tabpanel" aria-labelledby={`tab-${side}`} className="grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="lg:order-2">
          <div className="lg:sticky lg:top-24">
            <div className="grain relative grid min-h-[36rem] place-items-center overflow-hidden rounded-[2rem] bg-ink p-5 sm:p-8 lg:min-h-[min(42rem,calc(100dvh-7.5rem))]">
              <span aria-hidden className="lamps" />
              <span className="absolute left-5 top-5"><DemoTag dark>Illustration</DemoTag></span>
              <div className="pt-8 sm:pt-0">{visual}</div>
            </div>
          </div>
        </div>

        <ol ref={list} key={side} className="hidden lg:block lg:py-[12vh]">
          {steps.map((s, n) => (
            <li key={s.title} data-n={n} className="relative pb-24 pl-16 last:pb-0">
              {n < steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-[1.31rem] top-11 w-0.5 overflow-hidden bg-beige"><span className={cx("block h-full origin-top bg-gradient-to-b from-ember to-amber transition-transform duration-700", n < at ? "scale-y-100" : "scale-y-0")} /></span>}
              <button type="button" onClick={() => jump(n)} aria-current={n === at ? "step" : undefined} className="group block text-left">
                <span className={cx("absolute left-0 top-0 grid size-11 place-items-center rounded-full border font-display text-sm font-bold transition-colors duration-500", n < at ? "border-ember bg-ember text-ink" : n === at ? "pulse-dot border-ink bg-ink text-ivory" : "border-beige bg-ivory text-muted group-hover:border-ember")}>{n + 1}</span>
                <span className={cx("block transition-opacity duration-500", n === at ? "opacity-100" : "opacity-70 group-hover:opacity-100")}>
                  <span className="flex flex-wrap items-center gap-3"><span className="font-display text-2xl font-bold tracking-tight">{s.title}</span>{s.note && <DemoTag>{s.note}</DemoTag>}</span>
                  <span className="mt-2 block max-w-[46ch] leading-relaxed text-muted">{s.text}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>

        <div className="lg:hidden">
          <div className="mb-5 flex gap-1" aria-hidden>{steps.map((s, n) => <span key={s.title} className={cx("h-1 flex-1 rounded-full transition-colors duration-500", n <= at ? "bg-ember" : "bg-beige")} />)}</div>
          <div key={`${side}${at}`} className="swap min-h-40" aria-live="polite">
            <p className="eyebrow text-deep">Step {at + 1} of {steps.length}{step.note && ` · ${step.note}`}</p>
            <h3 className="mt-2 text-2xl font-bold tracking-tight">{step.title}</h3>
            <p className="mt-2 leading-relaxed text-muted">{step.text}</p>
          </div>
          <div className="mt-5 flex gap-3">
            <button type="button" disabled={at === 0} onClick={() => setAt(at - 1)} className="btn btn-outline flex-1"><Icon name="back" size={18} />Back</button>
            <button type="button" disabled={at === steps.length - 1} onClick={() => setAt(at + 1)} className="btn btn-primary flex-1">Next step<Icon name="arrow" size={18} /></button>
          </div>
        </div>
      </div>
    </div>
  );
}
