import { localeFor, tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Card, Field, Icon, LangSwitch, StateScreen } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Stat, Stats } from "../kit";

interface Restaurant { id: string; name: string; slug: string; currency: string; created_at: string; staff: number; tables: number; orders: number }

/** DineFlow's own view: every restaurant on the platform, counts only. Same shell as the staff screens. */
export function Platform({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const [rows, setRows] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => { api<{ data: Restaurant[] }>("/platform/restaurants").then((r) => setRows(r.data), (e: Error) => setError(e.message)); }, []);

  if (!rows) return <StateScreen busy={!error} icon="table" title={error ? tr("Couldn’t load restaurants") : tr("Loading restaurants")}>{error || tr("One moment…")}</StateScreen>;
  const shown = rows.filter((r) => r.name.toLowerCase().includes(query.trim().toLowerCase()));
  const sum = (k: "staff" | "tables" | "orders") => String(rows.reduce((n, r) => n + r[k], 0));

  return (
    <div className="min-h-dvh">
      <header className="df-ink flex items-center gap-3 px-4 py-3 lg:px-8">
        <span className="grid size-10 shrink-0 place-items-center rounded-md bg-primary text-primary-fg shadow-card"><Icon name="table" /></span>
        <p className="min-w-0 flex-1 truncate font-display text-base font-bold">{tr("DineFlow")}<span className="ml-2 text-xs font-normal opacity-60">{name}</span></p>
        <LangSwitch />
        <button type="button" onClick={onSignOut} aria-label={tr("Sign out")} className="grid size-9 cursor-pointer place-items-center rounded-full hover:bg-white/10"><Icon name="logout" size={18} /></button>
      </header>
      <main className="mx-auto w-full max-w-[100rem] p-4 sm:p-6 lg:p-8">
        <PageHeader title={tr("Restaurants")} subtitle={tr("Everyone on DineFlow")} action={<div className="w-64"><Field label={tr("Search by name")} value={query} onChange={(e) => setQuery(e.target.value)} /></div>} />
        <Stats>
          <Stat icon="home" label={tr("Restaurants")} value={String(rows.length)} />
          <Stat icon="table" tone="secondary" label={tr("Tables")} value={sum("tables")} />
          <Stat icon="orders" tone="success" label={tr("Orders")} value={sum("orders")} />
          <Stat icon="bell" tone="accent" label={tr("Staff accounts")} value={sum("staff")} />
        </Stats>
        {shown.length === 0 ? <Empty>{tr("No restaurant matches.")}</Empty> : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((r) => (
              <li key={r.id}>
                <Card className="grid gap-3 p-4">
                  <div>
                    <h2 className="truncate text-lg">{r.name}</h2>
                    <p className="text-xs text-muted">{r.slug} · {r.currency}{" "}{tr("· joined")}{" "}{new Date(r.created_at).toLocaleDateString(localeFor())}</p>
                  </div>
                  <dl className="grid grid-cols-3 gap-2 text-center">
                    {([["Staff", r.staff], ["Tables", r.tables], ["Orders", r.orders]] as const).map(([k, v]) => (
                      <div key={k} className="rounded-md bg-low py-2"><dt className="text-xs text-muted">{tr(k)}</dt><dd className="df-price text-xl">{v}</dd></div>
                    ))}
                  </dl>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
