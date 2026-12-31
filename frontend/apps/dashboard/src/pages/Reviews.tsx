import { localeFor, tr } from "@dineflow/i18n";
import { useState } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Card } from "@dineflow/ui";
import type { ApiOrder } from "../api";
import { Empty, PageHeader, Panel, Pills, Stat, Stats, ToneBars, tableNo, useLoad } from "../kit";

interface Review { rating: number; comment: string | null; at: string; order: ApiOrder }
const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);

/** Every guest review with who wrote it and what they ate, newest first. */
export function Reviews() {
  const [reviews] = useLoad<Review[]>("/dashboard/reviews", 15000);
  const [rating, setRating] = useState(0);
  const [find, setFind] = useState("");
  const all = reviews ?? [];
  const needle = find.trim().toLowerCase();
  const shown = all.filter((r) => (!rating || r.rating === rating)
    && (!needle || [r.order.customer?.name, r.order.customer?.phone, r.order.number].some((v) => v?.toLowerCase().includes(needle))));
  const average = all.length ? (all.reduce((n, r) => n + r.rating, 0) / all.length).toFixed(1) : "–";

  return (
    <section>
      <PageHeader title={tr("Reviews")} subtitle={tr("What guests said, newest first")} />
      {!reviews ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <>
          <Stats>
            <Stat icon="heart" label={tr("Average rating")} value={average} hint={tr("Out of 5 stars")} />
            <Stat icon="orders" tone="secondary" label={tr("Reviews")} value={String(all.length)} />
            <Stat icon="check" tone="success" label={tr("4 and 5 stars")} value={String(all.filter((r) => r.rating >= 4).length)} />
            <Stat icon="bell" tone="danger" label={tr("1 and 2 stars")} value={String(all.filter((r) => r.rating <= 2).length)} />
          </Stats>
          {all.length > 0 && (
            <Panel title={tr("Rating breakdown")} className="mb-4">
              <ToneBars rows={[5, 4, 3, 2, 1].map((n) => ({ label: `${n} ★`, value: all.filter((r) => r.rating === n).length, shown: String(all.filter((r) => r.rating === n).length), tone: n >= 4 ? "success" : n === 3 ? "accent" : "danger" }))} />
            </Panel>
          )}

          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <Pills label={tr("Rating")} value={rating} onChange={setRating}
              items={[{ value: 0, label: tr("Everything"), count: all.length }, ...[5, 4, 3, 2, 1].map((n) => ({ value: n, label: `${n} ★`, count: all.filter((r) => r.rating === n).length }))]} />
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label={tr("Search reviews")} placeholder={tr("Name, phone or order number")}
              className="h-10 w-full rounded-full border border-line bg-surface px-4 text-sm sm:w-72" />
          </div>
          {shown.length === 0 ? <Empty icon="heart">{all.length ? tr("No review matches.") : tr("No reviews yet. They appear here after guests rate a meal.")}</Empty> : (
            <Card className="overflow-hidden">
              <ol className="divide-y divide-line">
                {shown.map((r) => (
                  <li key={r.order.id}>
                    <article aria-label={tr("Order {0}", r.order.number)} className="grid gap-3 p-4 text-sm lg:grid-cols-[14rem_minmax(0,1fr)_minmax(0,1fr)] lg:gap-6">
                      <div className="grid content-start gap-1">
                        <p className="font-semibold">{r.order.customer?.name || tr("Not given")}</p>
                        {r.order.customer?.phone && <a className="font-mono text-primary underline" href={`tel:${r.order.customer.phone}`}>{r.order.customer.phone}</a>}
                        <p className="text-muted"><span className="font-mono">{r.order.number}</span> · {tr("Table")}{" "}{tableNo(r.order.table)}</p>
                        <time className="text-xs text-muted" dateTime={r.at}>{new Date(r.at).toLocaleString(localeFor(), { dateStyle: "medium", timeStyle: "short" })}</time>
                      </div>
                      <div className="grid content-start gap-2">
                        <p role="img" aria-label={tr("{0} of 5 stars", r.rating)} className="text-xl text-warning">{stars(r.rating)}</p>
                        {r.comment ? <p className="whitespace-pre-line break-words">{r.comment}</p> : <p className="text-muted">{tr("No comment")}</p>}
                      </div>
                      <div className="grid content-start gap-1.5 rounded-md bg-low p-3">
                        <ul className="grid gap-1.5">
                          {r.order.items.map((i, k) => (
                            <li key={k} className="flex justify-between gap-3">
                              <span className="min-w-0">{i.qty}× {i.name}
                                {i.choices.length > 0 && <span className="block text-xs text-muted">{i.choices.map((c) => c.label).join(", ")}</span>}
                                {i.note && <span className="block text-xs font-semibold text-warning">{tr("Note:")}{" "}{i.note}</span>}
                              </span>
                              <span className="df-price shrink-0">{formatMoney(i.qty * i.unit_price)}</span>
                            </li>
                          ))}
                        </ul>
                        {!!r.order.totals.discount && <p className="flex justify-between text-xs text-success"><span>{tr("Coupon discount")}</span><span className="df-price">−{formatMoney(r.order.totals.discount)}</span></p>}
                        {r.order.totals.charges.map((c) => <p key={`${c.name}-${c.rate_bps}`} className="flex justify-between text-xs text-muted"><span>{tr(c.name)} ({c.rate_bps / 100}%)</span><span className="df-price">{formatMoney(c.amount)}</span></p>)}
                        <p className="flex items-center justify-between gap-2 border-t border-line pt-1.5 font-bold">
                          <span className="flex items-center gap-2">{tr("Total")}<Badge tone={r.order.payment_status === "Paid" ? "success" : "warning"}>{tr(r.order.payment_status)}</Badge></span>
                          <span className="df-price">{formatMoney(r.order.totals.total)}</span>
                        </p>
                      </div>
                    </article>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </>
      )}
    </section>
  );
}
