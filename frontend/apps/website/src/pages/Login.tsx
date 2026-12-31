import { useState } from "react";
import { portalUrl, useSite } from "../api";
import { PointerArea, Words } from "../motion";
import { DemoCta, External, Eyebrow, Go, Icon, Pic, cx, tabKeys, type IconName } from "../ui";

interface Portal { id: string; icon: IconName; name: string; who: string; at: "restaurant" | "platform"; tag?: string; points: string[]; help: string; tone: string }
const PORTALS: Portal[] = [
  { id: "admin", icon: "store", name: "Restaurant Admin", who: "For restaurant owners", at: "restaurant", tone: "bg-blush text-deep", points: ["Menu, tables, staff and settings", "Bills, offers, reports and reviews", "AI assistant and subscription"], help: "Forgot your password? Use the link on the sign-in page and we will email you a new one." },
  { id: "staff", icon: "fork", name: "Restaurant Staff", who: "For waiters and kitchen staff", at: "restaurant", tone: "bg-leaf text-olive-deep", points: ["Take and follow orders", "Kitchen display and table requests", "Sign in with email, or a PIN on a registered device"], help: "This is the same sign-in page owners use. Your account decides what you see. If your PIN is locked, ask the owner to set a new one." },
  { id: "platform", icon: "shield", name: "DineFlow Platform Admin", who: "For DineFlow's own team", at: "platform", tag: "Restricted", tone: "bg-ink text-amber", points: ["Restaurants and subscriptions", "Support and website messages", "Platform settings"], help: "Accounts are created inside DineFlow only. There is no public registration." },
];

/** A signpost, not a sign-in form: each portal keeps its own sign-in, on its own address. */
export function Login() {
  const [at, setAt] = useState(0);
  const { site, failed, retry } = useSite();
  const p = PORTALS[at]!;
  const href = site && portalUrl(site.portals[p.at], window.location.hostname);
  return (
    <PointerArea as="section" className="overflow-hidden pb-24 pt-32 sm:pt-40">
      <div className="wrap grid gap-10 lg:grid-cols-[1.4fr_1fr] lg:gap-14">
        <div>
          <Eyebrow>Sign in</Eyebrow>
          <Words as="h1" text={"Welcome back\nto DineFlow."} className="h-hero mt-4" />
          <p className="mt-5 text-lg text-muted">Choose where you work and we will take you to the right sign-in page.</p>
          <div className="photo group relative mt-8 h-40 sm:h-48"><div className="depth absolute -inset-3"><Pic name="dining-dark" alt="" eager className="size-full" /></div><div className="absolute inset-0 bg-gradient-to-r from-ink/85 to-ink/20" /><p className="absolute bottom-6 left-7 font-serif text-2xl italic text-ivory">Hospitality first, technology second.</p></div>
          <div role="tablist" aria-label="Portals" aria-orientation="vertical" className="mt-6 grid gap-4">
            {PORTALS.map((x, i) => {
              const on = i === at;
              return (
                <button key={x.id} type="button" role="tab" id={`portal-${x.id}`} aria-selected={on} aria-controls="portal-panel" tabIndex={on ? 0 : -1} onClick={() => setAt(i)} onKeyDown={(e) => tabKeys(e, i, PORTALS.length, setAt)}
                  className={cx("group flex items-center gap-5 rounded-3xl border p-5 text-left transition-all duration-300 sm:p-6", on ? "ring-live border-ember bg-white shadow-xl shadow-ink/5" : "border-beige bg-soft hover:translate-x-1.5 hover:bg-white")}>
                  <span className={cx("grid size-13 shrink-0 place-items-center rounded-full transition-transform duration-500 group-hover:scale-110", x.tone)}><Icon name={x.icon} size={23} /></span>
                  <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-3 gap-y-1"><b className="font-display text-xl tracking-tight">{x.name}</b>{x.tag && <span className="rounded-full bg-beige px-2.5 py-0.5 text-xs font-medium">{x.tag}</span>}</span><span className="text-muted">{x.who}</span></span>
                  <Icon name="arrow" className={on ? "text-deep" : "text-muted"} />
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid content-start gap-6 lg:sticky lg:top-28 lg:self-start">
          <div id="portal-panel" role="tabpanel" aria-labelledby={`portal-${p.id}`} className="rounded-3xl border border-beige bg-white p-7 sm:p-9">
            <div key={p.id} className="swap">
              <span className={cx("grid size-14 place-items-center rounded-full", p.tone)}><Icon name={p.icon} size={25} /></span>
              <h2 className="title-2 mt-5">{p.name}</h2>
              <ul className="my-6 grid gap-3">{p.points.map((x) => <li key={x} className="flex gap-3"><Icon name="check" size={18} className="mt-1 text-ember" />{x}</li>)}</ul>
              {failed ? <div role="alert" className="rounded-2xl bg-[#ffedea] p-4 text-danger"><p>The sign-in address could not be loaded. DineFlow may be briefly unavailable.</p><button type="button" onClick={retry} className="mt-2 inline-flex min-h-10 items-center gap-2 font-semibold underline underline-offset-4"><Icon name="retry" size={16} />Try again</button></div>
                : href ? <External href={href} className="btn btn-primary w-full">Continue to sign in<Icon name="arrow" size={18} /></External>
                : <span role="status" className="btn btn-primary w-full" aria-disabled="true"><span className="spin size-4 rounded-full border-2 border-white/40 border-t-white" />Loading</span>}
              <p className="mt-5 text-sm leading-relaxed text-muted">{p.help}</p>
            </div>
          </div>
          <div className="grain relative isolate overflow-hidden rounded-3xl bg-ink p-7 text-ivory"><span aria-hidden className="lamps" /><h2 className="text-lg font-bold">Need a hand?</h2><p className="mt-2 text-ivory/75">Staff can ask their restaurant's owner first. Owners can write to us.</p><p className="mt-4"><Go to="/contact?topic=support#contact" className="inline-flex min-h-11 items-center font-semibold text-amber"><span className="u-line">Contact support</span></Go></p></div>
          <div className="flex flex-wrap items-center justify-between gap-4 px-2"><p className="text-muted">New to DineFlow?</p><DemoCta look="outline" /></div>
        </div>
      </div>
    </PointerArea>
  );
}
