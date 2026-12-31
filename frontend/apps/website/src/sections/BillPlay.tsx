import { addCharges, type Charge } from "@dineflow/mocks";
import { useState } from "react";
import { taka } from "../demo";
import { DemoTag, cx } from "../ui";

const FOOD = 120000;
const LINES = [
  { key: "service", name: "Service charge", rate: 5, on: "food" as const, start: true },
  { key: "duty", name: "Supplementary duty", rate: 10, on: "running" as const, start: false },
  { key: "vat", name: "VAT", rate: 5, on: "running" as const, start: true },
];

/** The same sums the product does, on a made-up bill: switch a charge on or change its rate and watch the lines move. */
export function BillPlay() {
  const [on, setOn] = useState(() => Object.fromEntries(LINES.map((l) => [l.key, l.start])));
  const [rate, setRate] = useState(() => Object.fromEntries(LINES.map((l) => [l.key, l.rate])));
  const charges: Charge[] = LINES.filter((l) => on[l.key]).map((l) => ({ name: l.name, rate_bps: Math.round(rate[l.key]! * 100), on: l.on }));
  const t = addCharges(FOOD, charges);
  return (
    <div className="grid overflow-hidden rounded-[2rem] border border-beige bg-white md:grid-cols-[1.15fr_1fr]">
      <div className="grid content-start gap-5 p-6 sm:p-9">
        <div className="flex items-center justify-between gap-3"><h3 className="text-xl font-bold tracking-tight">Try the bill rules</h3><DemoTag>Example rates</DemoTag></div>
        {LINES.map((l) => (
          <div key={l.key} className="border-t border-beige pt-4">
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 font-semibold">{l.name}
              <span className="relative"><input type="checkbox" role="switch" checked={on[l.key]} onChange={(e) => setOn({ ...on, [l.key]: e.target.checked })} className="peer sr-only" /><span className="block h-7 w-12 rounded-full bg-beige transition-colors peer-checked:bg-olive peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ember" /><span className="absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" /></span>
            </label>
            <div className={cx("flex items-center gap-4 transition-opacity", !on[l.key] && "opacity-40")}><input type="range" min={0.5} max={20} step={0.5} value={rate[l.key]} disabled={!on[l.key]} aria-label={`${l.name} rate`} aria-valuetext={`${rate[l.key]} percent`} onChange={(e) => setRate({ ...rate, [l.key]: Number(e.target.value) })} className="h-8 flex-1 accent-deep" /><span className="w-14 text-right font-semibold tabular-nums">{rate[l.key]}%</span></div>
          </div>
        ))}
      </div>
      <div className="grain relative isolate flex flex-col overflow-hidden justify-center bg-ink p-6 text-ivory sm:p-9" aria-live="polite">
        <span aria-hidden className="lamps" />
        <p className="eyebrow text-amber">Table bill</p>
        <dl className="mt-4 grid gap-3">
          <div className="flex justify-between"><dt>Food</dt><dd className="tabular-nums">{taka(t.subtotal)}</dd></div>
          {t.charges.map((c) => <div key={c.name} className="swap flex justify-between text-ivory/75"><dt>{c.name} {c.rate_bps / 100}%</dt><dd className="tabular-nums">{taka(c.amount)}</dd></div>)}
          <div className="flex items-baseline justify-between border-t border-coal-2 pt-4 font-display text-2xl font-bold"><dt>Total</dt><dd className="tabular-nums">{taka(t.total)}</dd></div>
        </dl>
        <p className="mt-6 text-sm text-ivory/65">Here duty and VAT are worked out on the food plus the lines above. You choose how each line is applied.</p>
      </div>
    </div>
  );
}
