import { useEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { FormProblem, sendInquiry, useSite } from "../api";
import { EMPTY, TOPIC_LABEL, TYPE_LABEL, body, check, fieldsOf, type Kind, type Values } from "../form";
import { PointerArea, Reveal, Words } from "../motion";
import { Shot } from "../sections/Blocks";
import { Eyebrow, Go, Icon, cx, tabKeys, type IconName } from "../ui";

const TABS: { kind: Kind; hash: string; label: string }[] = [{ kind: "demo", hash: "#book-demo", label: "Book a Demo" }, { kind: "contact", hash: "#contact", label: "Contact Us" }];

export function Contact() {
  const { hash, search } = useLocation();
  const go = useNavigate();
  const [kind, setKind] = useState<Kind>("demo");
  useEffect(() => { if (hash === "#contact") setKind("contact"); else if (hash === "#book-demo") setKind("demo"); }, [hash]);
  const pick = (n: number) => { const t = TABS[n]!; setKind(t.kind); void go({ search, hash: t.hash }, { replace: true, preventScrollReset: true, state: { stay: true } }); };
  const { site } = useSite();
  const facts = ([["mail", site?.contact.email, "mailto:"], ["phone", site?.contact.phone, "tel:"], ["pin", site?.contact.address, ""], ["clock", site?.contact.hours, ""]] as [IconName, string | null | undefined, string][]).filter((f) => f[1]);

  return (
    <>
      <PointerArea as="section" className="overflow-hidden border-b border-beige bg-soft pb-16 pt-32 sm:pb-20 sm:pt-40">
        <div className="wrap grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div className="grid justify-items-start gap-5"><Eyebrow>Connect with DineFlow</Eyebrow><Words as="h1" text={"Let’s talk about\nyour restaurant."} className="h-hero" /><p className="max-w-[48ch] text-lg leading-relaxed text-muted">See DineFlow with a sample menu, or ask us about onboarding, subscriptions, partnership or support.</p></div>
          <Shot name="host" alt="A host welcoming guests at a restaurant entrance" kind="wipe" className="aspect-[16/9]" />
        </div>
      </PointerArea>

      <section className="section !pt-14">
        <div className="wrap grid gap-10 lg:grid-cols-[1.45fr_1fr] lg:gap-14">
          <div>
            <span id="contact" className="block" /><span id="book-demo" className="block" />
            <div role="tablist" aria-label="What would you like to do?" className="relative mb-6 grid w-full max-w-md grid-cols-2 rounded-full border border-beige bg-white p-1.5">
              <span aria-hidden className={cx("absolute inset-y-1.5 left-1.5 w-[calc(50%-.375rem)] rounded-full bg-ink transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)]", kind === "contact" && "translate-x-full")} />
              {TABS.map((t, i) => <button key={t.kind} type="button" role="tab" id={`tab-${t.kind}`} aria-selected={kind === t.kind} aria-controls="contact-panel" tabIndex={kind === t.kind ? 0 : -1} onClick={() => pick(i)} onKeyDown={(e) => tabKeys(e, i, 2, pick)} className={cx("relative min-h-11 rounded-full text-sm font-semibold transition-colors duration-300", kind === t.kind ? "text-ivory" : "hover:text-deep")}>{t.label}</button>)}
            </div>
            <div id="contact-panel" role="tabpanel" aria-labelledby={`tab-${kind}`}><InquiryForm key={kind} kind={kind} /></div>
          </div>

          <div className="grid content-start gap-6 lg:pt-[4.6rem]">
            <Reveal kind="right" className="grain relative isolate overflow-hidden rounded-3xl bg-ink p-7 text-ivory sm:p-9">
              <span aria-hidden className="lamps" />
              {kind === "demo" ? <div key="d" className="swap"><Eyebrow tone="amber">What the demo covers</Eyebrow><h2 className="mt-3 text-2xl font-bold tracking-tight">Your dining room, step by step</h2><ul className="mt-6 grid gap-4">{["QR menu and guest ordering", "The AI dining assistant", "Menu, tables and availability", "Waiter and kitchen workflow", "VAT, service charge and bills", "Plans and setup for your restaurant"].map((x) => <li key={x} className="flex gap-3"><Icon name="check" className="text-ember" />{x}</li>)}</ul></div>
                : <div key="c" className="swap"><Eyebrow tone="amber">We can help with</Eyebrow><h2 className="mt-3 text-2xl font-bold tracking-tight">Pick the closest topic</h2><ul className="mt-6 grid gap-4">{[["General", "Anything about DineFlow"], ["Onboarding", "Setting up your restaurant"], ["Subscription", "Plans, prices and invoices"], ["Partnership", "Working together"], ["Support", "Help with an account you already have"]].map(([t, x]) => <li key={t} className="border-b border-coal-2 pb-3"><b>{t}</b><span className="block text-ivory/70">{x}</span></li>)}</ul></div>}
            </Reveal>
            {facts.length > 0 && <div className="swap rounded-3xl border border-beige bg-soft p-7"><h2 className="text-lg font-bold">Reach us directly</h2><ul className="mt-4 grid gap-3">{facts.map(([icon, text, scheme]) => <li key={icon} className="flex items-center gap-3"><Icon name={icon} className="text-deep" />{scheme ? <a className="u-line break-all" href={scheme + (scheme === "tel:" ? text!.replace(/[^\d+]/g, "") : text)}>{text}</a> : text}</li>)}</ul></div>}
            <p className="px-2 text-muted">Already use DineFlow? Owners can also open a support ticket from the dashboard. <Go to="/login" className="font-semibold text-deep underline underline-offset-4">Log in</Go></p>
          </div>
        </div>
      </section>
    </>
  );
}

type State = { at: "idle" } | { at: "sending" } | { at: "failed"; message: string } | { at: "sent"; reference: string; email: string };

function InquiryForm({ kind }: { kind: Kind }) {
  const [params] = useSearchParams();
  const [v, setV] = useState<Values>(EMPTY);
  const [touched, setTouched] = useState<Partial<Record<keyof Values, boolean>>>({});
  const [server, setServer] = useState<Partial<Record<keyof Values, string>>>({});
  const [state, setState] = useState<State>({ at: "idle" });
  const form = useRef<HTMLFormElement>(null);
  const done = useRef<HTMLHeadingElement>(null);
  // One key per message: a retry after a lost connection cannot send it twice; changed text gets a new key.
  const attempt = useRef<{ text: string; key: string }>(undefined);

  // "Ask about this plan" links arrive with the topic and plan in the address.
  const topic = params.get("topic"), plan = params.get("plan");
  useEffect(() => {
    if (kind !== "contact" || !topic || !(topic in TOPIC_LABEL)) return;
    setV((x) => ({ ...x, topic, message: x.message || (plan ? `I would like to know more about the ${plan.slice(0, 80)} plan.` : "") }));
  }, [kind, topic, plan]);
  useEffect(() => { if (state.at === "sent") done.current?.focus(); }, [state.at]);

  const errorOf = (f: keyof Values) => server[f] || (touched[f] ? check(kind, f, v[f]) : "");
  const field = (name: keyof Values) => ({
    name, value: v[name], error: errorOf(name), ok: !!touched[name] && !!v[name].trim() && !errorOf(name),
    onChange: (x: string) => { setV({ ...v, [name]: x }); setServer({ ...server, [name]: undefined }); },
    onBlur: () => { if (v[name]) setTouched((t) => ({ ...t, [name]: true })); },
  });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state.at === "sending") return;
    const wrong = fieldsOf(kind).filter((f) => check(kind, f, v[f]));
    setTouched(Object.fromEntries(fieldsOf(kind).map((f) => [f, true])));
    if (wrong[0]) { form.current?.querySelector<HTMLElement>(`[name="${wrong[0]}"]`)?.focus(); return; }
    const data = body(kind, v);
    const text = JSON.stringify(data);
    if (attempt.current?.text !== text) attempt.current = { text, key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("") };
    setState({ at: "sending" });
    try {
      const r = await sendInquiry(data, attempt.current.key);
      setState({ at: "sent", reference: r.reference, email: v.email.trim() });
    } catch (x) {
      const p = x instanceof FormProblem ? x : new FormProblem("Something went wrong, so your message was not sent. Please try again.");
      setServer(p.fields);
      setState({ at: "failed", message: p.fields.fax_number ? "Your browser filled in a hidden field. Please reload the page and try again." : p.message });
      const first = fieldsOf(kind).find((f) => p.fields[f]);
      if (first) form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    }
  }

  if (state.at === "sent") return (
    <div className="swap grid justify-items-center gap-4 rounded-3xl border border-beige bg-white px-6 py-20 text-center">
      <span className="pop grid size-20 place-items-center rounded-full bg-olive text-white"><Icon name="check" size={38} /></span>
      <h2 ref={done} tabIndex={-1} className="title-2 outline-none">{kind === "demo" ? "Your demo request is in." : "Your message has arrived."}</h2>
      <p role="status" className="max-w-[46ch] text-lg text-muted">Your reference is <b className="text-ink">{state.reference}</b>. We will reply to <span className="break-all">{state.email}</span>{kind === "demo" && " or call you to arrange a time"}.</p>
      <button type="button" onClick={() => { setV(EMPTY); setTouched({}); setServer({}); attempt.current = undefined; setState({ at: "idle" }); }} className="btn btn-outline mt-2">Send another</button>
    </div>
  );

  const busy = state.at === "sending";
  return (
    <form ref={form} noValidate onSubmit={(e) => void submit(e)} aria-busy={busy} className="swap rounded-3xl border border-beige bg-white p-6 sm:p-9">
      <h2 className="title-2">{kind === "demo" ? "Book a demo" : "Contact us"}</h2>
      <p className="mb-8 mt-2 text-muted">{kind === "demo" ? "Tell us a little about your restaurant and we will arrange a walkthrough." : "Write to us and the right person will answer."} Fields marked * are required.</p>
      <fieldset disabled={busy} className="grid gap-5 transition-opacity disabled:opacity-60 sm:grid-cols-2">
        {kind === "contact" && <Choice wide label="What is it about? *" options={TOPIC_LABEL} {...field("topic")} />}
        <Text label={kind === "demo" ? "Contact person *" : "Your name *"} autoComplete="name" max={80} required {...field("name")} />
        <Text label={`Restaurant name${kind === "demo" ? " *" : ""}`} autoComplete="organization" max={120} required={kind === "demo"} {...field("restaurant_name")} />
        <Text label="Email *" type="email" autoComplete="email" max={160} required {...field("email")} />
        <Text label={`Phone number${kind === "demo" ? " *" : ""}`} type="tel" autoComplete="tel" max={32} required={kind === "demo"} {...field("phone")} />
        {kind === "demo" && <><Choice label="Restaurant type *" empty="Choose a type" options={TYPE_LABEL} {...field("restaurant_type")} /><Text label="Number of branches *" type="number" max={4} required {...field("branches")} /><Text wide label="Best time to reach you" max={120} {...field("preferred_time")} /></>}
        <Text wide area label={kind === "demo" ? "Additional requirements" : "Message *"} max={3000} required={kind === "contact"} {...field("message")} />
        <div aria-hidden className="absolute -left-[999rem]"><label>Leave this empty<input tabIndex={-1} autoComplete="off" name="fax_number" value={v.fax_number} onChange={(e) => setV({ ...v, fax_number: e.target.value })} /></label></div>
      </fieldset>
      {state.at === "failed" && <p role="alert" className="swap mt-6 flex gap-3 rounded-2xl bg-[#ffedea] p-4 text-danger"><Icon name="alert" className="mt-0.5" />{state.message}</p>}
      <div className="mt-7 flex flex-wrap items-center justify-between gap-5">
        <button type="submit" disabled={busy} className="btn btn-primary min-w-48">{busy ? <><span className="spin size-4 rounded-full border-2 border-white/40 border-t-white" />Sending…</> : state.at === "failed" ? <><Icon name="retry" size={18} />Try again</> : <>{kind === "demo" ? "Request demo" : "Send message"}<Icon name="arrow" size={18} /></>}</button>
        <p className="max-w-[36ch] text-sm text-muted">We use these details only to answer you. See the <Go to="/privacy" className="underline underline-offset-4">Privacy Policy</Go>.</p>
      </div>
    </form>
  );
}

interface Common { name: string; label: string; value: string; error: string; ok: boolean; wide?: boolean; onChange: (v: string) => void; onBlur: () => void }
const look = (error: string, area?: boolean) => cx("peer w-full rounded-xl border bg-soft px-4 pb-2 pt-6 outline-none transition placeholder:text-transparent focus:bg-white focus:ring-4", area ? "min-h-36 resize-y" : "h-[3.75rem]", error ? "border-danger focus:ring-danger/10" : "border-beige focus:border-ember focus:ring-ember/15");
function Frame({ name, error, ok, wide, children, area }: { name: string; error: string; ok: boolean; wide?: boolean; children: ReactNode; area?: boolean }) {
  return <div className={cx("relative", wide && "sm:col-span-2")}>{children}{ok && !area && <Icon name="check" size={18} className="pop pointer-events-none absolute right-4 top-5 text-olive" />}<div className={cx("fold", error && "open")}><p id={`${name}-error`} aria-live="polite" className="text-sm text-danger"><span className="block pt-1.5">{error || "\u00a0"}</span></p></div></div>;
}
function Text({ label, type = "text", area, max, required, autoComplete, ...f }: Common & { type?: string; area?: boolean; max: number; required?: boolean; autoComplete?: string }) {
  const all = { id: f.name, name: f.name, value: f.value, required, placeholder: label, autoComplete, onBlur: f.onBlur, "aria-invalid": !!f.error, "aria-describedby": f.error ? `${f.name}-error` : undefined, className: look(f.error, area) };
  return (
    <Frame {...f} area={area}>
      {area ? <textarea {...all} maxLength={max} rows={4} onChange={(e) => f.onChange(e.target.value)} />
        : type === "number" ? <input {...all} inputMode="numeric" maxLength={max} onChange={(e) => f.onChange(e.target.value.replace(/\D/g, ""))} />
        : <input {...all} type={type} maxLength={max} onChange={(e) => f.onChange(e.target.value)} />}
      <label htmlFor={f.name} className={cx("pointer-events-none absolute left-4 top-2 origin-left text-xs font-medium transition-all duration-200 peer-placeholder-shown:top-[1.15rem] peer-placeholder-shown:text-base peer-focus:top-2 peer-focus:text-xs", f.error ? "text-danger" : "text-muted peer-focus:text-deep")}>{label}</label>
    </Frame>
  );
}
function Choice({ label, options, empty, ...f }: Common & { options: Record<string, string>; empty?: string }) {
  return (
    <Frame {...f} ok={false}>
      <select id={f.name} name={f.name} value={f.value} onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} aria-invalid={!!f.error} aria-describedby={f.error ? `${f.name}-error` : undefined} className={cx(look(f.error), "cursor-pointer appearance-none pr-12")}>
        {empty && <option value="" disabled>{empty}</option>}{Object.entries(options).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
      </select>
      <label htmlFor={f.name} className={cx("pointer-events-none absolute left-4 top-2 text-xs font-medium", f.error ? "text-danger" : "text-muted")}>{label}</label>
      <Icon name="down" size={18} className="pointer-events-none absolute right-4 top-5 text-muted" />
    </Frame>
  );
}
