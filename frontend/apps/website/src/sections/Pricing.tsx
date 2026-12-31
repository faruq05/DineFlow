import { formatMoney } from "@dineflow/mocks";
import { useState } from "react";
import { useSite, type Interval, type Plan } from "../api";
import { Reveal } from "../motion";
import { CtaLink, Icon, MoreLink, cx } from "../ui";

const PERIOD: Record<Interval, { tab: string; per: string }> = { month: { tab: "Monthly", per: "per month" }, quarter: { tab: "Every 3 months", per: "every 3 months" }, year: { tab: "Yearly", per: "per year" } };
const ask = (plan: Plan) => `/contact?topic=subscription&plan=${encodeURIComponent(plan.name)}#contact`;

/** The plans that are active in DineFlow's platform admin right now. Nothing about them is written here. */
export function Pricing() {
  const { site, failed, retry } = useSite();
  const [chosen, setChosen] = useState<Interval | null>(null);
  const [open, setOpen] = useState(0);
  const [table, setTable] = useState(false);

  if (failed) return (
    <div role="alert" className="grid justify-items-start gap-4 rounded-3xl border border-beige bg-white p-8"><p className="flex items-center gap-3 font-semibold"><Icon name="alert" className="text-deep" />Plans could not be loaded just now.</p><p className="text-muted">Try again, or ask us and we will send you the current prices.</p><div className="flex flex-wrap gap-3"><button type="button" onClick={retry} className="btn btn-outline"><Icon name="retry" size={18} />Try again</button><CtaLink to="/contact?topic=subscription#contact">Ask about pricing</CtaLink></div></div>
  );
  if (!site) return <div role="status" aria-label="Loading plans" className="grid gap-5 md:grid-cols-3">{[0, 1, 2].map((n) => <div key={n} className="h-96 animate-pulse rounded-3xl bg-beige/60" />)}</div>;
  if (!site.plans.length) return (
    <div className="grid gap-6 rounded-3xl bg-ink p-8 text-ivory sm:p-12 lg:grid-cols-[1fr_auto] lg:items-center"><div><h3 className="title-2">Pricing on request</h3><p className="mt-3 max-w-[56ch] text-ivory/75">Plans are not published yet. Tell us about your restaurant and we will send you the options that fit.</p></div><CtaLink to="/contact?topic=subscription#contact">Contact us for pricing</CtaLink></div>
  );

  const periods = (Object.keys(PERIOD) as Interval[]).filter((i) => site.plans.some((p) => p.prices[i]));
  const period = chosen && periods.includes(chosen) ? chosen : periods[0]!;
  const money = (n: number) => formatMoney(n, site.currency, "en-BD");
  const limitKeys = Object.keys(site.catalog.limits).filter((k) => site.plans.some((p) => k in p.limits));
  const featureKeys = Object.keys(site.catalog.features).filter((k) => site.plans.some((p) => p.features.includes(k)));
  const limit = (p: Plan, k: string) => (!(k in p.limits) ? "Ask us" : p.limits[k] === null ? "Unlimited" : p.limits[k] === 0 ? "Not included" : p.limits[k]!.toLocaleString("en"));

  return (
    <div>
      {periods.length > 1 && (
        <div role="group" aria-label="Billing period" className="mb-8 flex w-fit max-w-full flex-wrap rounded-full border border-beige bg-white p-1.5">
          {periods.map((i) => <button key={i} type="button" aria-pressed={period === i} onClick={() => setChosen(i)} className={cx("min-h-10 rounded-full px-4 text-sm font-semibold transition-colors sm:px-5", period === i ? "bg-ink text-ivory" : "hover:text-deep")}>{PERIOD[i].tab}</button>)}
        </div>
      )}
      <div className={cx("grid gap-5", site.plans.length === 2 ? "md:grid-cols-2" : site.plans.length > 2 && "md:grid-cols-2 lg:grid-cols-3")}>
        {site.plans.map((p, i) => {
          const on = i === open;
          const price = p.prices[period];
          return (
            <Reveal key={p.name} kind="zoom" delay={i * 90}>
              <article onPointerEnter={() => setOpen(i)} onFocus={() => setOpen(i)} className={cx("flex h-full flex-col rounded-3xl border p-7 transition-colors duration-500", on ? "ring-live border-ink bg-ink text-ivory" : "border-beige bg-white")}>
                <h3 className="text-2xl font-bold tracking-tight">{p.name}</h3>
                {p.description && <p className={cx("mt-2 min-h-12", on ? "text-ivory/75" : "text-muted")}>{p.description}</p>}
                <p className={cx("mt-5 border-t pt-5", on ? "border-coal-2" : "border-beige")} aria-live="polite">
                  {price ? <><span key={period} className="swap inline-block font-display text-4xl font-bold tracking-tight">{money(price)}</span> <span className={on ? "text-ivory/70" : "text-muted"}>{PERIOD[period].per}</span></> : <span className="font-semibold">Not offered {PERIOD[period].tab.toLowerCase()}</span>}
                </p>
                <ul className="my-6 grid gap-2.5 text-[0.95rem]">
                  {limitKeys.filter((k) => k in p.limits && p.limits[k] !== 0).slice(0, 4).map((k) => <li key={k} className="flex gap-3"><Icon name="check" size={18} className="mt-0.5 text-ember" /><span><b>{limit(p, k)}</b> {site.catalog.limits[k]!.replace(/^(?!AI|SMS)./, (c) => c.toLowerCase())}</span></li>)}
                  {p.features.map((k) => <li key={k} className="flex gap-3"><Icon name="check" size={18} className="mt-0.5 text-ember" />{site.catalog.features[k] ?? k}</li>)}
                </ul>
                <CtaLink to={ask(p)} look={on ? "primary" : "outline"} className="mt-auto">Ask about {p.name}</CtaLink>
              </article>
            </Reveal>
          );
        })}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <button type="button" aria-expanded={table} aria-controls="plan-table" onClick={() => setTable(!table)} className="inline-flex min-h-11 items-center gap-2 font-semibold text-deep"><Icon name="down" size={18} className={cx("transition-transform duration-300", table && "rotate-180")} /><span className="u-line">{table ? "Hide the full comparison" : "Compare every plan side by side"}</span></button>
        <MoreLink to="/features?topic=subscriptions#faq">Read subscription answers</MoreLink>
      </div>
      <div id="plan-table" className={cx("fold", table && "open")}>
        <div>
          <div className="mt-5 overflow-x-auto rounded-3xl border border-beige bg-white" tabIndex={0} role="region" aria-label="Plan comparison">
            <table className="w-full min-w-[40rem] text-left text-[0.95rem]">
              <thead><tr className="border-b border-beige"><th scope="col" className="px-6 py-4 font-semibold">Included</th>{site.plans.map((p) => <th key={p.name} scope="col" className="px-4 py-4 font-display font-bold">{p.name}</th>)}</tr></thead>
              <tbody className="[&_tr:hover]:bg-soft [&_tr]:border-b [&_tr]:border-beige [&_tr]:transition-colors [&_tr:last-child]:border-0">
                {periods.map((i) => <tr key={i}><th scope="row" className="px-6 py-3.5 font-medium">{PERIOD[i].tab} price</th>{site.plans.map((p) => <td key={p.name} className="px-4 py-3.5 tabular-nums">{p.prices[i] ? money(p.prices[i]) : "Not offered"}</td>)}</tr>)}
                {limitKeys.map((k) => <tr key={k}><th scope="row" className="px-6 py-3.5 font-medium">{site.catalog.limits[k]}</th>{site.plans.map((p) => <td key={p.name} className="px-4 py-3.5 tabular-nums">{limit(p, k)}</td>)}</tr>)}
                {featureKeys.map((k) => <tr key={k}><th scope="row" className="px-6 py-3.5 font-medium">{site.catalog.features[k]}</th>{site.plans.map((p) => <td key={p.name} className="px-4 py-3.5">{p.features.includes(k) ? <span className="inline-flex items-center gap-2"><Icon name="check" size={18} className="text-olive-deep" />Yes</span> : <span className="text-muted">No</span>}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
