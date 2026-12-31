import type { CSSProperties } from "react";
import { Reveal } from "../motion";
import { QrArt } from "../screens";
import { AiDemo } from "../sections/AiDemo";
import { FinalCta, Hero } from "../sections/Blocks";
import { Journey } from "../sections/Journey";
import { Pricing } from "../sections/Pricing";
import { DemoTag, Intro } from "../ui";

export function HowItWorks() {
  return (
    <>
      <Hero photo="scan" eyebrow="How it works" title={"From table to kitchen,\nin a few simple steps."}
        side={<div role="img" aria-label="Illustration of a table QR code being scanned" className="mx-auto max-lg:hidden"><div className="tilt"><div className="float relative rounded-[2rem] bg-ivory p-8 text-ink shadow-2xl" style={{ "--beam": "13rem" } as CSSProperties}><span className="absolute left-4 top-4 size-8 rounded-tl-2xl border-l-4 border-t-4 border-ember" /><span className="absolute right-4 top-4 size-8 rounded-tr-2xl border-r-4 border-t-4 border-ember" /><span className="absolute bottom-16 left-4 size-8 rounded-bl-2xl border-b-4 border-l-4 border-ember" /><span className="absolute bottom-16 right-4 size-8 rounded-br-2xl border-b-4 border-r-4 border-ember" /><QrArt className="size-52" /><span className="scan-beam absolute inset-x-7 top-7 h-1 rounded bg-ember shadow-[0_0_24px_6px_rgb(230_106_53/0.6)]" /><p className="mt-6 text-center font-display font-bold">Table 8</p></div></div></div>}>
        <p className="max-w-[52ch] text-lg leading-relaxed text-ivory/85">Follow a guest from the first scan to the final bill, then see what your team does on the other side.</p>
      </Hero>

      <section id="journey" className="section"><div className="wrap"><Intro eyebrow="Step by step" title={"Two journeys,\none connected flow."} className="mb-10" /><Journey /></div></section>

      <section id="ai-assistant" className="grain section relative isolate overflow-hidden bg-ink text-ivory">
        <span aria-hidden className="lamps" />
        <div className="wrap grid gap-12">
          <div className="grid items-end gap-8 lg:grid-cols-2"><Intro dark eyebrow="AI dining assistant" title={"Ask it what\nyou would ask a waiter."} /><Reveal delay={150} className="grid justify-items-start gap-4 text-lg leading-relaxed text-ivory/80"><p>Pick a question, add a dish, and take the order through to confirmation. In a restaurant, the same assistant works from that restaurant's own menu.</p><DemoTag dark>Prepared answers, sample menu</DemoTag></Reveal></div>
          <Reveal kind="zoom"><AiDemo summary /></Reveal>
          <p className="max-w-[80ch] text-sm text-ivory/65">The live assistant uses an AI model and can make mistakes. It does not guarantee allergy safety, and guests with an allergy are asked to speak to staff.</p>
        </div>
      </section>

      <section id="pricing" className="section border-b border-beige bg-soft"><div className="wrap"><Intro eyebrow="Plans and pricing" title={"Plans for\nyour restaurant."} className="mb-10">Prices, limits and features come straight from the plans DineFlow offers today. A subscription starts with a conversation, then an invoice.</Intro><Pricing /></div></section>

      <FinalCta photo="host" title="Start with a guided walkthrough." text="Request a demo, talk through your menu, tables and billing, and we will plan the setup with you." />
    </>
  );
}
