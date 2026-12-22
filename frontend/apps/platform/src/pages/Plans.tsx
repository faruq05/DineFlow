import { tr } from "@dineflow/i18n";
import { useEffect, useState } from "react";
import { Badge, Button, Card, Field, Sheet, cx } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, fromMinor, money, num, toMinor, useAction, useCan, useLoad } from "../kit";
import type { Interval, PlanCatalog, PlanRow } from "../types";

const INTERVAL_TEXT: Record<Interval, string> = { month: "Monthly", quarter: "Quarterly", year: "Yearly" };

/** Plans DineFlow sells to restaurants. Changing a plan never changes what current subscribers pay. */
export function Plans() {
  const can = useCan();
  const [raw, reload] = useLoad<PlanRow[]>("/platform/plans");
  const [catalog, setCatalog] = useState<PlanCatalog | null>(null);
  const [editing, setEditing] = useState<PlanRow | "new" | null>(null);
  useLoadCatalog(setCatalog);
  const manage = can("plans.manage");

  return (
    <>
      <PageHeader title={tr("Plans")} subtitle={tr("What restaurants can subscribe to: prices per period, limits and features.")}
        action={manage && catalog && <Button onClick={() => setEditing("new")}>{tr("New plan")}</Button>} />
      {!raw || !catalog ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : raw.length === 0 ? <Empty icon="box">{tr("No plans yet. Create the first one.")}</Empty> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {raw.map((p) => (
            <Card key={p.id} className={cx("grid content-start gap-3 border-t-4 p-4", p.is_active ? "border-t-[var(--c-success,#15803d)]" : "border-t-[var(--c-danger,#ba1a1a)]")}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><p className="truncate font-display text-lg font-bold">{p.name}</p><p className="font-mono text-xs text-muted">{p.code}</p></div>
                <Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? tr("Active") : tr("Hidden")}</Badge>
              </div>
              {p.description && <p className="text-sm text-muted">{p.description}</p>}
              <ul className="grid gap-1 text-sm">
                {catalog.intervals.map((i) => (
                  <li key={i} className="flex justify-between"><span className="text-muted">{tr(INTERVAL_TEXT[i])}</span><span className="df-price">{p.prices[i] ? money(p.prices[i]!, catalog.currency) : "–"}</span></li>
                ))}
              </ul>
              <ul className="grid gap-0.5 border-t border-line pt-2 text-xs text-muted">
                {Object.entries(catalog.limits).map(([k, label]) => (
                  <li key={k} className="flex justify-between"><span>{tr(label)}</span><span>{k in p.limits ? (p.limits[k] === null ? tr("Unlimited") : num(p.limits[k]!)) : "–"}</span></li>
                ))}
              </ul>
              <p className="text-xs text-muted">{p.features.length ? p.features.map((f) => tr(catalog.features[f] ?? f)).join(" · ") : tr("No extra features")}</p>
              <div className="flex items-center justify-between border-t border-line pt-2">
                <span className="text-xs text-muted">{tr("{0} subscribers", p.subscribers)}</span>
                {manage && <Button size="sm" variant="outline" onClick={() => setEditing(p)}>{tr("Edit")}</Button>}
              </div>
            </Card>
          ))}
        </div>
      )}
      {catalog && <PlanSheet key={editing === null ? "none" : editing === "new" ? "new" : editing.id} plan={editing} catalog={catalog} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void reload(); }} />}
    </>
  );
}

/** The plans endpoint also returns the catalog of limits, features and intervals a plan can use. */
function useLoadCatalog(set: (c: PlanCatalog) => void) {
  useEffect(() => { void api<{ catalog: PlanCatalog }>("/platform/plans").then((r) => set(r.catalog), () => {}); }, [set]);
}

function PlanSheet({ plan, catalog, onClose, onSaved }: { plan: PlanRow | "new" | null; catalog: PlanCatalog; onClose: () => void; onSaved: () => void }) {
  const existing = plan && plan !== "new" ? plan : null;
  const [form, setForm] = useState({ code: existing?.code ?? "", name: existing?.name ?? "", description: existing?.description ?? "", is_active: existing?.is_active ?? true });
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(catalog.intervals.map((i) => [i, fromMinor(existing?.prices[i])])));
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(Object.keys(catalog.limits).map((k) => [k, existing ? (existing.limits[k] === null || existing.limits[k] === undefined ? "" : String(existing.limits[k])) : ""])));
  const [features, setFeatures] = useState<string[]>(existing?.features ?? []);
  const { run, busy } = useAction();

  const submit = () => void run(async () => {
    const body = {
      ...form, description: form.description || null, features,
      prices: Object.fromEntries(catalog.intervals.map((i) => [i, prices[i] ? toMinor(prices[i]!) : null])),
      limits: Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, v.trim() === "" ? null : Math.max(0, Math.floor(Number(v)))])),
    };
    await api(existing ? `/platform/plans/${existing.id}` : "/platform/plans", { method: existing ? "PATCH" : "POST", body });
    onSaved();
  }, tr("Plan saved"));

  return (
    <Sheet open={plan !== null} onClose={onClose} title={existing ? tr("Edit plan") : tr("New plan")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label={tr("Name")} required maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label={tr("Code")} required maxLength={40} hint={tr("Lowercase letters, numbers and dashes")} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <Field label={tr("Description")} maxLength={300} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{tr("Price per period ({0})", catalog.currency)}</p>
        {catalog.intervals.map((i) => (
          <Field key={i} label={tr(INTERVAL_TEXT[i])} inputMode="decimal" hint={tr("Leave empty if not offered")} value={prices[i] ?? ""} onChange={(e) => setPrices({ ...prices, [i]: e.target.value })} />
        ))}
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{tr("Limits")}</p>
        {Object.entries(catalog.limits).map(([k, label]) => (
          <Field key={k} label={tr(label)} inputMode="numeric" hint={tr("Leave empty for unlimited")} value={limits[k] ?? ""} onChange={(e) => setLimits({ ...limits, [k]: e.target.value })} />
        ))}
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{tr("Features")}</p>
        {Object.entries(catalog.features).map(([k, label]) => (
          <label key={k} className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={features.includes(k)} onChange={() => setFeatures(features.includes(k) ? features.filter((f) => f !== k) : [...features, k])} />{tr(label)}
          </label>
        ))}
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />{tr("Available to assign")}
        </label>
        <Button type="submit" size="lg" loading={busy}>{tr("Save plan")}</Button>
      </form>
    </Sheet>
  );
}
