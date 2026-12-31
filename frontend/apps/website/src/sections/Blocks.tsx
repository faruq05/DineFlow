import { useRef, useState, type ReactNode } from "react";
import { Parallax, PointerArea, Reveal, Words, useCarousel, useInView } from "../motion";
import { GuestView, Phone, StaffView, type GuestScreen, type StaffScreen } from "../screens";
import { CtaLink, DemoCta, Eyebrow, Icon, Pic, cx, tabKeys, type IconName, type PhotoName } from "../ui";

/** The dark opening of a page: photo behind, light that follows the mouse, words in front. */
export function Hero({ photo, eyebrow, title, children, side, tall }: { photo: PhotoName; eyebrow: string; title: string; children: ReactNode; side?: ReactNode; tall?: boolean }) {
  return (
    <PointerArea as="section" glow className={cx("grain relative isolate flex items-center overflow-hidden bg-ink text-ivory", tall ? "min-h-[max(44rem,100dvh)]" : "min-h-[34rem]")}>
      <div aria-hidden className="absolute inset-0 -z-20 overflow-hidden"><div className="depth absolute -inset-5" style={{ "--d": -14 } as React.CSSProperties}><Parallax depth={90} scale={1.18} className="size-full"><Pic name={photo} alt="" eager sizes="100vw" className="size-full object-cover" /></Parallax></div></div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(90deg,rgb(23_23_20/.94),rgb(23_23_20/.72)_48%,rgb(23_23_20/.38))] max-lg:bg-ink/75" />
      <span aria-hidden className="lamps" />
      <div className={cx("wrap grid items-center gap-14 pb-20 pt-36", !!side && "lg:grid-cols-[1.15fr_1fr]")}>
        <div className="grid justify-items-start gap-6">
          <Eyebrow tone="amber">{eyebrow}</Eyebrow>
          <Words as="h1" text={title} className="h-hero" />
          {children}
        </div>
        {side}
      </div>
    </PointerArea>
  );
}

export function FinalCta({ title, text, photo = "busy-room" }: { title: string; text: string; photo?: PhotoName }) {
  return (
    <PointerArea as="section" glow className="grain relative isolate overflow-hidden bg-ink text-ivory">
      <div aria-hidden className="absolute inset-0 -z-20 overflow-hidden"><Parallax depth={70} scale={1.2} className="size-full"><Pic name={photo} alt="" sizes="100vw" className="size-full object-cover" /></Parallax></div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-ink/80" /><span aria-hidden className="lamps" />
      <div className="wrap grid justify-items-center gap-6 py-28 text-center sm:py-36">
        <Words text={title} className="title-1 max-w-[20ch] sm:!text-[3.4rem]" />
        <Reveal delay={150} className="max-w-[54ch] text-lg text-ivory/80">{text}</Reveal>
        <Reveal kind="zoom" delay={260} className="flex flex-wrap justify-center gap-4"><DemoCta /><CtaLink to="/contact#contact" look="ghost">Contact Us</CtaLink></Reveal>
      </div>
    </PointerArea>
  );
}

/** A photo that is uncovered as it arrives and drifts slightly while the page moves. */
export function Shot({ name, alt, className, kind = "mask", against, sizes }: { name: PhotoName; alt: string; className?: string; kind?: "mask" | "wipe"; against?: boolean; sizes?: string }) {
  return <Reveal kind={kind} className={cx("photo", className)} style={{ "--dir": against ? -1 : 1 } as React.CSSProperties}><Parallax className="size-full"><Pic name={name} alt={alt} sizes={sizes} /></Parallax></Reveal>;
}

export type Look = { guest: GuestScreen } | { staff: StaffScreen };
export interface Part { icon: IconName; title: string; text: string; look: Look; tag?: string }
export function View({ look }: { look: Look }) {
  return "guest" in look ? <Phone><div key={look.guest} className="h-full"><GuestView screen={look.guest} /></div></Phone> : <StaffView screen={look.staff} />;
}

/** A list of parts beside one picture of the product: choosing a part opens its explanation and changes the picture. */
export function Explorer({ parts, label, flip, dark }: { parts: Part[]; label: string; flip?: boolean; dark?: boolean }) {
  const [at, setAt] = useState(0);
  const part = parts[at]!;
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <ul aria-label={label} className={cx("self-start", flip && "lg:order-2")}>
        {parts.map((p, i) => {
          const on = i === at;
          return (
            <Reveal as="li" key={p.title} kind={flip ? "right" : "left"} delay={i * 60} className={cx("border-b", dark ? "border-coal-2" : "border-beige")}>
              <button type="button" aria-expanded={on} onClick={() => setAt(i)} className="group flex w-full items-center gap-4 py-4 text-left">
                <span className={cx("grid size-11 shrink-0 place-items-center rounded-full transition-colors duration-300", on ? "bg-ember text-ink" : dark ? "bg-coal-2 group-hover:text-ember" : "bg-white group-hover:text-deep")}><Icon name={p.icon} /></span>
                <span className="flex-1 text-lg font-semibold">{p.title}</span>
                {p.tag && <span className={cx("rounded-full px-2.5 py-1 text-xs font-medium", dark ? "bg-coal-2 text-amber" : "bg-[#ffeeda] text-[#7f5700]")}>{p.tag}</span>}
                <Icon name="down" size={18} className={cx("transition-transform duration-300", on && "rotate-180")} />
              </button>
              <div className={cx("fold", on && "open")}><div><p className={cx("pb-5 pl-[3.75rem] pr-4 leading-relaxed", dark ? "text-ivory/75" : "text-muted")}>{p.text}</p></div></div>
            </Reveal>
          );
        })}
      </ul>
      <PointerArea glow className={cx("grain relative isolate grid min-h-[37rem] place-items-center overflow-hidden rounded-[2rem] p-5 sm:p-8", dark ? "bg-coal" : "bg-beige")}>
        <div className="tilt w-full"><div className="grid place-items-center"><View look={part.look} /></div></div>
      </PointerArea>
    </div>
  );
}

const STEPS: { icon: IconName; label: string; title: string; text: string; look: Look }[] = [
  { icon: "qr", label: "Scan QR", title: "One scan opens the table's menu", text: "Guests point their camera at the code on the table. The menu opens in the browser, with no app and no account.", look: { guest: "scan" } },
  { icon: "book", label: "Explore menu", title: "Dishes they can see", text: "Photos, prices, sizes and details, with sold-out dishes marked, in English or Bangla.", look: { guest: "menu" } },
  { icon: "spark", label: "Ask AI", title: "Help choosing, when they want it", text: "The assistant answers from your menu and adds a dish when the guest asks. It is optional, and you control it.", look: { guest: "ai" } },
  { icon: "shield", label: "Review and confirm", title: "Nothing is sent by accident", text: "Guests check the cart and total, and add a name and number. A one-time SMS code can be switched on as an extra check.", look: { guest: "cart" } },
  { icon: "send", label: "Submit order", title: "Straight to your order board", text: "The order arrives with its table, dishes and notes. Nothing is paid until the food is served.", look: { staff: "incoming" } },
  { icon: "pot", label: "Kitchen", title: "Clear work for the kitchen", text: "The kitchen display shows each dish and its note. Mark dishes preparing, then ready.", look: { staff: "kitchen" } },
  { icon: "fork", label: "Serve", title: "Served to the right table", text: "Waiters see what is ready and where it goes. The guest's phone shows it too.", look: { guest: "track" } },
];

/** Home page: seven stages from scan to served. It plays by itself until someone picks a stage. */
export function ScanToServed() {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { live: true, margin: "-20% 0px -20% 0px" });
  const [at, pick] = useCarousel(STEPS.length, 4200, visible);
  const s = STEPS[at]!;
  return (
    <div ref={ref}>
      <div role="tablist" aria-label="Order stages" className="no-bar relative -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 lg:mx-0 lg:grid lg:grid-cols-7 lg:gap-0 lg:px-0">
        <span aria-hidden className="absolute left-[7.14%] right-[7.14%] top-7 hidden h-0.5 bg-beige lg:block"><span className="block h-full origin-left bg-gradient-to-r from-ember to-amber transition-transform duration-700" style={{ transform: `scaleX(${at / (STEPS.length - 1)})` }} /></span>
        {STEPS.map((x, i) => (
          <button key={x.label} type="button" role="tab" id={`stage-${i}`} aria-selected={i === at} aria-controls="stage-panel" tabIndex={i === at ? 0 : -1} onClick={() => pick(i)} onKeyDown={(e) => tabKeys(e, i, STEPS.length, pick)} className="group relative grid w-28 shrink-0 justify-items-center gap-3 rounded-2xl py-0.5 text-center lg:w-auto">
            <span className={cx("grid size-14 place-items-center rounded-full border transition-all duration-500", i === at ? "scale-105 border-ink bg-ink text-amber" : i < at ? "border-ember bg-ember text-ink" : "border-beige bg-white group-hover:border-ember")}><Icon name={x.icon} size={23} /></span>
            <span className={cx("text-sm font-semibold transition-colors", i === at ? "text-ink" : "text-muted group-hover:text-ink")}>{x.label}</span>
          </button>
        ))}
      </div>
      <div id="stage-panel" role="tabpanel" aria-labelledby={`stage-${at}`} className="mt-10 grid items-center gap-8 overflow-hidden rounded-[2rem] bg-white p-6 sm:p-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14 lg:p-14">
        <div key={at} className="swap lg:min-h-52"><p className="eyebrow text-deep">Stage {at + 1} of {STEPS.length}</p><h3 className="title-2 mt-3">{s.title}</h3><p className="mt-4 max-w-[48ch] text-lg leading-relaxed text-muted">{s.text}</p></div>
        <PointerArea glow className="grain relative isolate grid h-[27rem] place-items-start justify-center overflow-hidden rounded-3xl bg-ink px-4 pt-10 sm:px-8"><span aria-hidden className="lamps" /><div className="depth flex w-full justify-center" style={{ "--d": 8 } as React.CSSProperties}><View look={s.look} /></div></PointerArea>
      </div>
    </div>
  );
}
