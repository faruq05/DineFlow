import type { CSSProperties } from "react";
import { useRef } from "react";
import { dish, taka } from "../demo";
import { Reveal, Words, useCarousel, useInView } from "../motion";
import { GuestView, Phone, QrArt, StaffView, type GuestScreen } from "../screens";
import { AiDemo } from "../sections/AiDemo";
import { FinalCta, Hero, ScanToServed, Shot } from "../sections/Blocks";
import { OrderFlow } from "../sections/OrderFlow";
import { CtaLink, DemoCta, DishPic, Eyebrow, Icon, Intro, MoreLink } from "../ui";

const SCREENS: GuestScreen[] = ["menu", "ai", "cart", "track"];
const layer = (n: number) => ({ "--d": n }) as CSSProperties;

function HeroPhone() {
  const ref = useRef<HTMLDivElement>(null);
  const [at] = useCarousel(SCREENS.length, 3800, useInView(ref, { live: true }));
  return (
    <div ref={ref} role="img" aria-label="Illustration of the guest menu on a phone, moving through browsing, asking the assistant, the cart and order tracking" className="relative mx-auto w-fit max-lg:mt-2">
      <div aria-hidden>
        <div className="depth" style={layer(16)}><div className="tilt"><Phone><div key={at} className="h-full"><GuestView screen={SCREENS[at]!} /></div></Phone></div></div>
        <div className="depth absolute -left-10 top-16 sm:-left-24" style={layer(34)}><div className="float flex items-center gap-3 rounded-2xl bg-ivory p-3 pr-5 text-ink shadow-2xl"><span className="rounded-lg bg-ink p-1.5 text-ivory"><QrArt className="size-8" /></span><span className="text-sm"><b className="block">Table 8</b><span className="text-muted">Scan to order</span></span></div></div>
        <div className="depth absolute -right-6 bottom-40 max-sm:hidden sm:-right-16" style={layer(-26)}><div className="float flex items-center gap-3 rounded-2xl bg-ivory p-2.5 pr-5 text-ink shadow-2xl" style={{ animationDelay: "-3s" }}><DishPic slug="mango-lassi" className="size-12 rounded-xl" /><span className="text-sm"><b className="block">{dish("mango-lassi").name}</b><span className="text-muted">{taka(18000)}</span></span></div></div>
        <div className="depth absolute -left-6 bottom-14 sm:-left-20" style={layer(24)}><div className="float flex items-center gap-2 rounded-full bg-leaf px-4 py-2.5 text-sm font-semibold text-olive-deep shadow-2xl" style={{ animationDelay: "-5s" }}><Icon name="check" size={16} />Sent to the kitchen</div></div>
      </div>
    </div>
  );
}

const WHO = [
  { photo: "cafe", alt: "Guests having brunch by the window of a bright café", title: "Restaurants and cafés", text: "Guests browse and order at their own pace while your team keeps up with the rush." },
  { photo: "fine-dining", alt: "A sommelier pouring wine at a candlelit table", title: "Fine dining", text: "Tell the story of each dish, and leave servers free for the table instead of the notepad." },
  { photo: "hotel", alt: "A couple dining in an elegant hotel restaurant", title: "Hotel dining rooms", text: "One restaurant, its own menu, tables, team and bill rules, run from one dashboard." },
] as const;
const WHY = [
  ["Easier menu discovery", "Photos, clear details and answers to questions, without waiting for someone to be free."],
  ["Fewer lost details", "What the guest chose is what the kitchen reads: table, size, extras and note."],
  ["A calmer floor", "Everyone sees the same order status, so fewer trips are spent asking."],
  ["One place to manage", "Menu, tables, staff, bills, reviews and daily reports in one dashboard."],
] as const;
const START = [["Book a demo", "Show us how your restaurant works and see DineFlow with a sample menu."], ["Set up together", "Your menu, tables, staff and tax rules go in. You print the QR codes."], ["Open for orders", "Guests scan, your team serves, and every bill follows your rules."]] as const;

export function Home() {
  return (
    <>
      <Hero tall photo="dining-dark" eyebrow="For dine-in restaurants" title={"Smarter dining.\nSeamless operations."} side={<HeroPhone />}>
        <p className="max-w-[50ch] text-lg leading-relaxed text-ivory/85">DineFlow connects your guests, waiters and kitchen. Guests scan the table, explore the menu and order. Your team sees every order through to the final bill.</p>
        <div className="flex flex-wrap gap-4"><DemoCta /><CtaLink to="/features" look="ghost">Explore Features</CtaLink></div>
        <p className="mt-6 hidden items-center gap-3 text-sm text-ivory/70 lg:flex"><Icon name="down" size={18} className="cue" />Scroll to follow an order</p>
      </Hero>

      <section className="section overflow-hidden">
        <div className="wrap grid items-center gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
          <div>
            <Intro eyebrow="The connected dining room" title={"One platform.\nThe entire dining\nexperience."}>In a busy service, guests wait for a menu, waiters carry orders by hand and the kitchen works from half the story.</Intro>
            <Reveal delay={200} className="mt-5 max-w-[52ch] leading-relaxed">DineFlow puts the guest's order, the waiter's floor, the kitchen's work and the owner's settings in one system, so everyone is looking at the same thing.</Reveal>
            <Reveal delay={280} className="mt-6"><MoreLink to="/about">Read our philosophy</MoreLink></Reveal>
          </div>
          <div className="grid grid-cols-[1.45fr_1fr] items-end gap-4 sm:gap-6">
            <Shot name="table-qr" alt="A set table with a QR code stand beside the plate" className="aspect-[1.05]" />
            <Shot name="kitchen-pass" alt="A chef finishing a plate while a server waits at the pass" kind="wipe" className="aspect-[0.8] translate-y-10" against sizes="30vw" />
          </div>
        </div>
      </section>

      <section className="section border-y border-beige bg-soft">
        <div className="wrap"><Intro eyebrow="Guest journey" title="From scan to served." className="mb-12">Pick a stage to see what the guest or your team sees. The screens are illustrations with a sample menu.</Intro><ScanToServed /></div>
      </section>

      <section className="section overflow-hidden">
        <div className="wrap grid gap-24 lg:gap-32">
          <Intro eyebrow="Capabilities" title={"Designed for every\nmoment of service."} />
          <div className="group grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <Shot name="guest-phone" alt="A guest reading the menu on a phone at a candlelit table" kind="wipe" className="aspect-[4/3]" />
            <div className="grid gap-4"><Reveal kind="right"><Eyebrow>Smart QR menu</Eyebrow><h3 className="title-2 mt-3">A menu that is always today's menu</h3><p className="mt-4 text-lg leading-relaxed text-muted">Change a price, add a special or mark a dish sold out, and guests see it on their phones. Nothing to reprint.</p></Reveal><MoreLink to="/features#guest">Explore the guest experience</MoreLink></div>
          </div>
          <div className="group grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <Shot name="kitchen-line" alt="Two chefs plating dishes in an open kitchen" className="aspect-[4/3] lg:order-2" />
            <div className="grid gap-4"><Reveal kind="left"><Eyebrow tone="olive">Orders and kitchen</Eyebrow><h3 className="title-2 mt-3">Kitchen and floor, on the same page</h3><p className="mt-4 text-lg leading-relaxed text-muted">Orders reach the board with the table and every note. The kitchen moves each dish forward, and waiters know what to carry and where.</p></Reveal><MoreLink to="/features#orders">Explore orders and kitchen</MoreLink></div>
          </div>
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
            <div className="grid gap-10">
              <Reveal kind="left" className="border-t border-beige pt-7"><Eyebrow>Restaurant management</Eyebrow><h3 className="mt-3 text-2xl font-bold tracking-tight">Menus, tables, staff and settings in one place</h3><p className="mt-3 text-muted">Build the menu, print table codes, create waiter and kitchen accounts and match the guest menu to your brand.</p><div className="mt-2"><MoreLink to="/features#management">See restaurant management</MoreLink></div></Reveal>
              <Reveal kind="left" delay={120} className="border-t border-beige pt-7"><Eyebrow tone="olive">Billing</Eyebrow><h3 className="mt-3 text-2xl font-bold tracking-tight">Bills that follow your rules</h3><p className="mt-3 text-muted">VAT, supplementary duty and service charge are worked out for you. Guests pay after the meal by cash or card, or online if you offer it.</p><div className="mt-2"><MoreLink to="/features#billing">See billing</MoreLink></div></Reveal>
            </div>
            <Reveal kind="zoom" className="grain relative isolate grid place-items-center overflow-hidden rounded-[2rem] bg-beige p-5 sm:p-10"><StaffView screen="menu" /></Reveal>
          </div>
        </div>
      </section>

      <section className="grain section relative isolate overflow-hidden bg-ink text-ivory">
        <span aria-hidden className="lamps" />
        <div className="wrap grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <Intro dark eyebrow="AI dining assistant" title={"A thoughtful guide to\nyour menu, right at the table."}>Guests ask in their own words. The assistant answers from the menu you set up, shows the dishes and adds them to the cart when asked.</Intro>
            <Shot name="harissa" alt="Charred chicken with flatbread, herbs and lemon" kind="wipe" className="mt-8 aspect-[2.1]" />
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4"><p className="max-w-[44ch] text-sm text-ivory/65">It never promises that a dish is free of an allergen. Guests with an allergy are told to ask staff.</p><MoreLink dark to="/how-it-works#ai-assistant">Try the full demo</MoreLink></div>
          </div>
          <Reveal kind="zoom"><AiDemo /></Reveal>
        </div>
      </section>

      <section className="section">
        <div className="wrap"><Intro eyebrow="Live operations" title={"One order.\nOne shared view."} className="mb-20 lg:mb-28">Follow a single order from the table to the kitchen and back.</Intro><OrderFlow /></div>
      </section>

      <section className="section border-y border-beige bg-soft">
        <div className="wrap">
          <Intro eyebrow="Who it serves" title={"For rooms where\npeople sit down to eat."} className="mb-12" />
          <div className="grid gap-x-6 gap-y-10 md:grid-cols-3">
            {WHO.map((w, i) => <article key={w.title} className={i === 1 ? "group md:translate-y-12" : "group"}><Shot name={w.photo} alt={w.alt} className="aspect-[4/3.4]" sizes="(min-width: 768px) 33vw, 100vw" /><h3 className="mt-5 text-xl font-bold tracking-tight">{w.title}</h3><p className="mt-2 text-muted">{w.text}</p></article>)}
          </div>
          <div className="h-12 max-md:hidden" />
        </div>
      </section>

      <section className="section">
        <div className="wrap grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div><Eyebrow>Why DineFlow</Eyebrow><Words text={"Calm technology that stays out of the way of good food."} className="h-serif mt-4" /></div>
          <dl className="grid gap-x-10 sm:grid-cols-2">{WHY.map(([t, x], i) => <Reveal key={t} delay={i * 80} className="border-t border-ink/20 py-7"><dt className="font-display text-xl font-bold tracking-tight">{t}</dt><dd className="mt-2 leading-relaxed text-muted">{x}</dd></Reveal>)}</dl>
        </div>
      </section>

      <section className="section border-t border-beige bg-soft">
        <div className="wrap grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div className="lg:sticky lg:top-32 lg:self-start"><Intro eyebrow="Getting started" title="From first call to first order.">We set up your restaurant with you, then hand you the keys.</Intro><div className="mt-6 flex flex-wrap items-center gap-6"><DemoCta /><MoreLink to="/how-it-works#pricing">See plans</MoreLink></div></div>
          <ol>{START.map(([t, x], i) => <Reveal as="li" key={t} kind="right" delay={i * 110} className="grid grid-cols-[4.5rem_1fr] items-baseline border-b border-beige py-8 first:pt-0"><span aria-hidden className="font-serif text-5xl italic text-ember">{i + 1}</span><div><h3 className="text-2xl font-bold tracking-tight">{t}</h3><p className="mt-2 max-w-[50ch] text-lg text-muted">{x}</p></div></Reveal>)}</ol>
        </div>
      </section>

      <FinalCta title="Ready to connect your restaurant?" text="See QR ordering, the AI dining assistant, kitchen workflow and billing in one walkthrough." />
    </>
  );
}
