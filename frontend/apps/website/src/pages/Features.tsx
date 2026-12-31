import { useEffect, useState } from "react";
import { calm, Reveal } from "../motion";
import { BillPlay } from "../sections/BillPlay";
import { Explorer, FinalCta, Hero, Shot, type Part } from "../sections/Blocks";
import { Faq } from "../sections/Faq";
import { Desk } from "../screens";
import { CtaLink, DemoTag, Icon, Intro, MoreLink, cx } from "../ui";

const SECTIONS = [["guest", "Guest experience"], ["ai", "AI assistant"], ["orders", "Orders and kitchen"], ["management", "Management"], ["billing", "Billing"], ["platform", "Platform"], ["faq", "FAQ"]] as const;

/** Stays under the header and marks the section being read. */
function SubNav() {
  const [at, setAt] = useState("");
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((all) => all.forEach((e) => { setAt((now) => (e.isIntersecting ? e.target.id : now === e.target.id ? "" : now)); }), { rootMargin: "-30% 0px -65% 0px" });
    SECTIONS.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  // Keep the marked link in sight on narrow screens, without moving the page.
  useEffect(() => {
    const a = document.querySelector<HTMLElement>(`[data-sub="${at}"]`);
    const bar = a?.closest("ul");
    if (a && bar) bar.scrollTo({ left: a.offsetLeft - bar.clientWidth / 2 + a.clientWidth / 2, behavior: calm() ? "auto" : "smooth" });
  }, [at]);
  return (
    <nav aria-label="On this page" className="sticky top-[4.75rem] z-30 border-b border-beige bg-soft/95 backdrop-blur">
      <ul className="wrap no-bar relative flex gap-1 overflow-x-auto py-2">
        {SECTIONS.map(([id, label]) => (
          <li key={id}><a data-sub={id} href={`#${id}`} aria-current={at === id ? "location" : undefined} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" }); history.replaceState(history.state, "", `#${id}`); }}
            className={cx("inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-4 text-sm font-semibold transition-colors duration-300", at === id ? "bg-ink text-ivory" : "hover:text-deep")}>{label}</a></li>
        ))}
      </ul>
    </nav>
  );
}

const GUEST: Part[] = [
  { icon: "qr", title: "QR table ordering", text: "Each table has its own code, so every order already knows where it belongs. It opens in the phone's browser.", look: { guest: "scan" } },
  { icon: "book", title: "Digital menu", text: "Categories, photos, prices and offers in the restaurant's own style. Sold-out dishes are marked. Guests can switch between English and Bangla.", look: { guest: "menu" } },
  { icon: "fork", title: "Dish details and choices", text: "Sizes, extras, ingredients, spice level, dietary tags and allergens where the restaurant has filled them in, plus a note for the kitchen.", look: { guest: "dish" } },
  { icon: "cart", title: "Cart for the whole table", text: "People at one table add dishes from their own phones. The total, with every charge, is shown before anything is sent.", look: { guest: "cart" } },
  { icon: "shield", title: "Guest details and one-time code", text: "Guests give a name and mobile number. A restaurant can also require a 6-digit code by SMS before the order is accepted.", look: { guest: "code" }, tag: "Code is optional" },
  { icon: "clock", title: "Live order tracking", text: "Every dish shows its own progress. Guests can call a server, ask for the bill or order more from the same screen.", look: { guest: "track" } },
  { icon: "bill", title: "Bill, receipt and review", text: "One bill for the table after the meal. The guest can have the receipt emailed and leave one review per order.", look: { guest: "bill" } },
];
const AI: Part[] = [
  { icon: "search", title: "Questions in everyday words", text: "“Something light”, “what is spicy?”, “what goes in this?” Guests type as they would speak.", look: { guest: "ai" } },
  { icon: "book", title: "Answers from your menu", text: "It works from the dishes, prices, ingredients, spice levels, tags and offers you have entered. If the menu does not say, the assistant should tell the guest so.", look: { staff: "menu" } },
  { icon: "cart", title: "Builds the cart when asked", text: "“Two mango lassi, please” puts them in the cart. The guest still reviews the cart and sends the order.", look: { guest: "cart" } },
  { icon: "lock", title: "Under the owner's control", text: "Switch it on or off, write its instructions, test it in a playground, read past chats and return to an earlier version.", look: { staff: "ai" } },
];
const MANAGE: Part[] = [
  { icon: "store", title: "Restaurant profile and look", text: "Name, address, opening hours, language and time zone, with a studio for the colours and fonts of the guest menu.", look: { staff: "settings" } },
  { icon: "book", title: "Menu, categories and availability", text: "Dishes with photos, sizes, extras, combos and allergens, in English and Bangla. One switch marks a dish sold out.", look: { staff: "menu" } },
  { icon: "qr", title: "Tables and QR codes", text: "Create tables by area, print each code, and replace or switch off a code whenever you need to.", look: { staff: "qr" } },
  { icon: "users", title: "Staff, roles and PIN sign-in", text: "Owner, waiter and kitchen roles, each seeing only its own work. Waiters and kitchen staff can use a PIN on a shared device.", look: { staff: "staff" } },
  { icon: "spark", title: "Offers and coupons", text: "Mark today's special, run a percentage offer between two dates, or give out single-use coupons.", look: { staff: "offers" } },
  { icon: "chart", title: "Reports, reviews and activity", text: "Daily sales and payment methods, guest ratings, and a log of who did what.", look: { staff: "report" } },
];
const BOARD: [string, string, string][] = [["Submitted", "#1043", "Table 5"], ["Accepted", "#1040", "Rooftop 7"], ["Preparing", "#1042", "Table 8"], ["Ready", "#1039", "Table 1"], ["Served", "#1037", "Table 2"]];
const PAY: Part[] = [
  { icon: "card", title: "Payment methods", text: "Staff record cash and card at the cashier. Online payment goes through your own SSLCommerz merchant account.", look: { staff: "payments" }, tag: "Online is optional" },
  { icon: "bill", title: "Charges you define", text: "VAT, supplementary duty, service charge or any other line, each with its rate and what it applies to.", look: { staff: "charges" } },
  { icon: "check", title: "Settle and close", text: "A table can be settled once everything is served. Closing it fixes the bill, so later changes to settings never alter it.", look: { staff: "settle" } },
  { icon: "clock", title: "Order history", text: "Look up past orders with their dishes, payments and who handled them. Owners can record a refund.", look: { staff: "history" } },
];

export function Features() {
  return (
    <>
      <Hero photo="dining-dark" eyebrow="Features and answers" title={"Everything your\nrestaurant needs,\nconnected."}
        side={<div role="img" aria-label="Illustration of an order in the kitchen" className="mx-auto w-full max-w-sm max-lg:hidden"><div className="tilt"><div className="float rounded-3xl bg-ivory p-5 text-ink shadow-2xl"><div className="flex items-center justify-between"><b>Table 8, order #1042</b><DemoTag>Illustration</DemoTag></div><p className="mt-4 border-t border-beige pt-4">1 × Kacchi Biryani</p><p className="mt-1">2 × Mango Lassi</p><p className="mt-4 flex items-center gap-2 rounded-xl bg-leaf px-4 py-3 font-semibold text-olive-deep"><Icon name="pot" />In the kitchen</p></div></div></div>}>
        <p className="max-w-[52ch] text-lg leading-relaxed text-ivory/85">What guests, waiters, the kitchen and owners can do in DineFlow today. Anything optional is marked, so you know what you would be switching on.</p>
      </Hero>
      <SubNav />

      <section id="guest" className="section overflow-hidden"><div className="wrap"><Intro eyebrow="Guest experience" title={"From the first scan\nto the final bill."} className="mb-12">Select a feature to see it on the guest's phone.</Intro><Explorer label="Guest features" parts={GUEST} /></div></section>

      <section id="ai" className="grain section relative isolate overflow-hidden bg-ink text-ivory">
        <span aria-hidden className="lamps" />
        <div className="wrap"><Intro dark eyebrow="AI dining assistant, optional" title={"Menu advice, grounded\nin your menu."} className="mb-12">An assistant on the guest's phone for the questions a menu alone cannot answer.</Intro><Explorer dark flip label="AI assistant features" parts={AI} />
          <Reveal className="mt-10 flex flex-wrap items-center justify-between gap-5 rounded-3xl border border-coal-2 bg-coal p-6"><p className="flex max-w-[70ch] gap-4 text-ivory/80"><Icon name="alert" className="mt-0.5 text-amber" />AI can make mistakes, and it cannot guarantee that a dish is free of an allergen. Guests with an allergy should always speak to staff before ordering.</p><CtaLink to="/how-it-works#ai-assistant" look="light" arrow>Try the demo</CtaLink></Reveal></div>
      </section>

      <section id="orders" className="section">
        <div className="wrap">
          <div className="grid gap-12 lg:grid-cols-2 lg:gap-20"><Intro eyebrow="Orders" title={"Every order on\none live board."}>New orders arrive with the table, dishes, choices and notes. Staff move them forward by dragging or tapping, or take an order for a guest who prefers to speak to a person.</Intro><Intro tone="olive" eyebrow="Kitchen and floor" title={"Each dish has\nits own progress."}>The kitchen marks dishes preparing and ready, even part of a group. Waiters see what to serve, along with tables that have asked for help or for the bill.</Intro></div>
          <Reveal kind="zoom" className="mt-14"><Desk title="Order tracking" tag="Illustration" className="!max-w-none [&>div:last-child]:!h-auto"><ol className="no-bar grid grid-flow-col auto-cols-[minmax(10.5rem,1fr)] gap-3 overflow-x-auto">{BOARD.map(([s, n, t], i) => <li key={s} className="rounded-2xl bg-soft p-3"><p className="mb-3 flex items-center gap-2 text-xs font-semibold"><span className={cx("size-2 rounded-full", i < 2 ? "bg-ember" : i === 2 ? "bg-amber" : "bg-olive")} />{s}</p><div className="rounded-xl border border-beige bg-white p-3 transition duration-300 hover:-translate-y-1 hover:border-ember hover:shadow-lg"><b className="block">{n}</b><span className="text-xs text-muted">{t}</span></div></li>)}</ol></Desk></Reveal>
          <Shot name="kitchen-line" alt="Chefs plating dishes under copper lamps in an open kitchen" className="mt-6 aspect-[1.3] sm:aspect-[2.6]" sizes="100vw" />
        </div>
      </section>

      <section id="management" className="section overflow-hidden border-y border-beige bg-soft"><div className="wrap"><Intro eyebrow="Restaurant management" title={"Run the restaurant\nfrom one dashboard."} className="mb-12">Set it up once, change it whenever service does.</Intro><Explorer flip label="Management features" parts={MANAGE} /></div></section>

      <section id="billing" className="section">
        <div className="wrap grid gap-16"><Intro eyebrow="Billing and payments" title={"Bills by your rules.\nPayment after the meal."}>Guests are never asked to pay when they order. DineFlow works out the bill from the lines you set, and the money goes to your restaurant.</Intro><Reveal kind="zoom"><BillPlay /></Reveal><Explorer label="Billing features" parts={PAY} /></div>
      </section>

      <section id="platform" className="border-y border-beige bg-soft py-20">
        <div className="wrap grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div><Intro eyebrow="Platform and subscriptions" title={"The part we\nlook after."} /><div className="mt-5"><MoreLink to="/how-it-works#pricing">View plans</MoreLink></div></div>
          <dl className="grid gap-x-10 sm:grid-cols-2">{[["Onboarding", "DineFlow's team sets up your restaurant and invites the owner by email."], ["Subscriptions", "Plans with clear limits and features. See your plan, request a change and pay invoices from your dashboard."], ["Support", "Owners open tickets from the dashboard and follow the replies there."], ["Access", "DineFlow staff work in a separate, restricted system with their own roles. Each restaurant's data is kept apart from every other."]].map(([t, x], i) => <Reveal key={t} delay={i * 70} className="border-t border-ink/20 py-6"><dt className="font-display text-xl font-bold tracking-tight">{t}</dt><dd className="mt-2 leading-relaxed text-muted">{x}</dd></Reveal>)}</dl>
        </div>
      </section>

      <section id="faq" className="section"><div className="wrap max-w-4xl!"><Intro eyebrow="Frequently asked questions" title={"Answers for\nrestaurant teams."} className="mb-10" /><Faq /></div></section>
      <FinalCta title="See every feature in action." text="We will walk you through the guest's side and your team's side, using a sample menu." />
    </>
  );
}
