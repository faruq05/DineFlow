import { useState } from "react";
import { Reveal, Words } from "../motion";
import { FinalCta, Hero, Shot } from "../sections/Blocks";
import { Eyebrow, Icon, Intro, cx, type IconName } from "../ui";

const GAPS = [
  ["Guests wait to ask", "A paper menu cannot say how spicy a dish is, or that it sold out ten minutes ago."],
  ["Details get lost", "“No onions, table six” passes from guest to waiter to kitchen, and can change on the way."],
  ["Nobody has the full picture", "Waiters walk to the pass to check. The kitchen cannot see the floor."],
  ["Bills take working out", "Taxes, service charge and shared orders are added up at the busiest moment."],
] as const;

const PEOPLE: { id: string; icon: IconName; name: string; x: number; y: number; gives: string; gets: string }[] = [
  { id: "guest", icon: "users", name: "Guests", x: 14, y: 22, gives: "Their order, choices and notes, from their own phone.", gets: "A clear menu, live progress and a bill they can read." },
  { id: "waiter", icon: "bell", name: "Waiters", x: 86, y: 22, gives: "Orders accepted, dishes served, payments recorded.", gets: "Every table, every request and what is ready to carry." },
  { id: "kitchen", icon: "pot", name: "Kitchen", x: 14, y: 78, gives: "The state of each dish: preparing, then ready.", gets: "Exactly what to cook, for which table, with the guest's note." },
  { id: "owner", icon: "store", name: "Owners", x: 86, y: 78, gives: "The menu, tables, staff, tax rules and look of the restaurant.", gets: "Daily sales, reviews and a record of who did what." },
];

/** Who gives what to whom, with DineFlow in the middle. */
function People() {
  const [on, setOn] = useState("guest");
  const p = PEOPLE.find((x) => x.id === on)!;
  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
      <div className="relative mx-auto aspect-[1.15] w-full max-w-[40rem]">
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          {PEOPLE.map((x) => <path key={x.id} d={`M${x.x} ${x.y} Q50 ${x.y} 50 50`} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={on === x.id ? 2.5 : 1.5} className={cx("transition-[stroke] duration-500", on === x.id ? "dash stroke-ember" : "stroke-[#55534d]")} />)}
        </svg>
        <span className="absolute left-1/2 top-1/2 grid size-24 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ember text-center font-display font-bold text-ink shadow-[0_0_70px_rgb(230_106_53/0.45)] sm:size-32 sm:text-lg">DineFlow</span>
        {PEOPLE.map((x) => (
          <button key={x.id} type="button" aria-pressed={on === x.id} onClick={() => setOn(x.id)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOn(x.id); }} className="group absolute grid -translate-x-1/2 -translate-y-1/2 justify-items-center gap-2" style={{ left: `${x.x}%`, top: `${x.y}%` }}>
            <span className={cx("grid size-16 place-items-center rounded-full border transition-all duration-500 sm:size-20", on === x.id ? "scale-110 border-amber bg-amber text-ink" : "border-[#55534d] bg-coal text-ivory group-hover:border-ember")}><Icon name={x.icon} size={27} /></span>
            <span className="font-semibold">{x.name}</span>
          </button>
        ))}
      </div>
      <div key={on} className="swap" aria-live="polite">
        <h3 className="title-2">{p.name}</h3>
        <dl className="mt-6 grid gap-6 text-lg"><div className="border-l-2 border-ember pl-5"><dt className="eyebrow text-amber">What they put in</dt><dd className="mt-1.5 text-ivory/85">{p.gives}</dd></div><div className="border-l-2 border-olive pl-5"><dt className="eyebrow text-amber">What they get back</dt><dd className="mt-1.5 text-ivory/85">{p.gets}</dd></div></dl>
      </div>
    </div>
  );
}

const BELIEFS = [
  ["Hospitality first", "Technology should give people more time with guests. If a screen gets between a server and a table, it is wrong."],
  ["Simple under pressure", "Every screen has to make sense at eight in the evening with a full room."],
  ["Honest intelligence", "The AI assistant speaks from the restaurant's own menu, and says so when the menu does not hold the answer."],
  ["Your restaurant, your rules", "Menu, look, taxes, payment methods and optional checks are set by each restaurant. Its data is kept apart from every other."],
] as const;

export function About() {
  return (
    <>
      <Hero photo="team" eyebrow="About DineFlow" title={"Reimagining the\nrestaurant experience."}><p className="max-w-[54ch] text-lg leading-relaxed text-ivory/85">DineFlow is software for restaurants where people sit down to eat. It joins the table, the floor, the kitchen and the office around one thing they all share: the order.</p></Hero>

      <section className="section">
        <div className="wrap grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div className="lg:sticky lg:top-32 lg:self-start"><Intro eyebrow="The problem" title={"Small gaps slow\nthe whole room."}>Good restaurants run on communication. On a full night, that is the first thing to stretch.</Intro></div>
          <ul>{GAPS.map(([t, x], i) => <Reveal as="li" key={t} kind="right" delay={i * 70} className="group grid gap-2 border-b border-beige py-8 first:pt-0 sm:grid-cols-[1fr_1.3fr] sm:gap-8"><h3 className="text-2xl font-bold tracking-tight transition-colors duration-300 group-hover:text-deep">{t}</h3><p className="text-lg leading-relaxed text-muted">{x}</p></Reveal>)}</ul>
        </div>
      </section>

      <section className="section overflow-hidden border-y border-beige bg-soft">
        <div className="wrap group grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <Shot name="guest-phone" alt="A guest choosing dishes on a phone at the table" kind="wipe" className="aspect-[4/3]" />
          <div><Intro eyebrow="Our approach" title={"One connected thread\nfrom table to kitchen."}>The guest writes the order once, on their own phone or with a waiter. That same order is what the kitchen cooks from, what the floor serves from and what the bill is made from.</Intro><Reveal delay={200} className="mt-5 leading-relaxed">Because nobody copies it from one place to another, there is much less to get wrong. And because everyone sees it move, there is much less to ask.</Reveal></div>
        </div>
      </section>

      <section className="grain section relative isolate overflow-hidden bg-ink text-ivory">
        <span aria-hidden className="lamps" /><div className="wrap"><Intro dark eyebrow="Connected dining" title={"Four groups of people.\nOne evening."} className="mb-14">Choose a group to see what it gives and what it gets back. DineFlow's own team stays in the background, looking after accounts, subscriptions and support.</Intro><People /></div>
      </section>

      <section className="section overflow-hidden">
        <div className="wrap grid gap-24 lg:gap-36">
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
            <div><Eyebrow>Our mission</Eyebrow><Words text="Give restaurants practical, welcoming tools that make dine-in service feel effortless." className="h-serif mt-4" /><Reveal delay={200} className="mt-6 max-w-[50ch] text-lg leading-relaxed text-muted">We take the repeated steps out of a service, the copying, checking and adding up, so the team can spend its attention on food and guests.</Reveal></div>
            <Shot name="table-qr" alt="A table laid for dinner with a small QR code stand" className="aspect-[4/3]" />
          </div>
          <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
            <Shot name="kitchen-pass" alt="A chef and a server working together at the pass" kind="wipe" className="aspect-[4/3.6]" against />
            <div><Eyebrow tone="olive">Our vision</Eyebrow><Words text="A dining room where technology stays quiet and hospitality leads every moment." className="h-serif mt-4" /><Reveal delay={200} className="mt-6 max-w-[50ch] text-lg leading-relaxed text-muted">We want a small neighbourhood restaurant to run as smoothly as a large one, without losing what makes people come back.</Reveal></div>
          </div>
        </div>
      </section>

      <section className="grain section relative isolate overflow-hidden bg-ink text-ivory">
        <span aria-hidden className="lamps" />
        <div className="wrap"><Intro dark eyebrow="Product philosophy" title={"Four principles behind\nevery workflow."} className="mb-14" /><ol className="grid gap-x-12 md:grid-cols-2">{BELIEFS.map(([t, x], i) => <Reveal as="li" key={t} kind={i % 2 ? "right" : "left"} delay={(i % 2) * 90} className="group border-t border-[#55534d] py-8 transition-colors duration-500 hover:border-ember"><h3 className="text-2xl font-bold tracking-tight">{t}</h3><p className="mt-3 max-w-[52ch] text-lg leading-relaxed text-ivory/75">{x}</p></Reveal>)}</ol></div>
      </section>

      <FinalCta photo="host" title="Let’s build a better dining experience." text="Tell us about your dining room, your menu and how your team works today." />
    </>
  );
}
