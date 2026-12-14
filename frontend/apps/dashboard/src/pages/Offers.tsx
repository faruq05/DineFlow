import { tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, Field, Select, Switch } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, useAction, useLoad } from "../kit";

interface Offer { id: number; dish: string | null; label: string | null; percent_off: number; is_special: boolean; starts_at: string; ends_at: string; state: "running" | "upcoming" | "ended" }
interface Data { offers: Offer[]; dishes: { id: number; name_en: string; price_minor: number }[] }

const STATES = { running: "Running", upcoming: "Coming", ended: "Ended" } as const;
/** `YYYY-MM-DDTHH:mm` for the date inputs. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function Offers() {
  const [data, reload] = useLoad<Data>("/dashboard/offers", 30000);
  return (
    <section>
      <PageHeader title={tr("Offers and specials")} subtitle={tr("An offer lowers what guests are charged while it runs")} />
      {!data ? <p role="status" className="text-sm text-muted">{tr("Loading…")}</p> : (
        <div className="grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)] xl:items-start">
          <NewOffer dishes={data.dishes} reload={reload} />
          <OfferList offers={data.offers} reload={reload} />
        </div>
      )}
    </section>
  );
}

function NewOffer({ dishes, reload }: { dishes: Data["dishes"]; reload: () => Promise<unknown> }) {
  const [dish, setDish] = useState(String(dishes[0]?.id ?? ""));
  const [percent, setPercent] = useState("10");
  const [label, setLabel] = useState("");
  const [special, setSpecial] = useState(false);
  const [starts, setStarts] = useState(() => local(new Date()));
  const [ends, setEnds] = useState(() => `${local(new Date()).slice(0, 10)}T23:59`);
  const { run, busy } = useAction();
  function add(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api("/dashboard/offers", { method: "POST", body: { menu_item_id: Number(dish), percent_off: Number(percent || 0), is_special: special, label: label.trim() || null, starts_at: starts, ends_at: ends } });
      setLabel("");
      await reload();
    }, "Offer saved");
  }
  return (
    <Card className="p-5">
      <form onSubmit={add} className="grid gap-3">
        <h2 className="text-lg">{tr("New offer")}</h2>
        <Select label={tr("Dish")} value={dish} onChange={setDish} options={dishes.map((d) => ({ value: String(d.id), label: `${d.name_en} (${formatMoney(d.price_minor)})` }))} />
        <Field label={tr("Discount (%)")} type="number" min={0} max={90} required value={percent} onChange={(e) => setPercent(e.target.value)} />
        <label className="flex items-center justify-between gap-2 text-sm">{tr("Today's special")}<Switch label={tr("Today's special")} checked={special} onChange={setSpecial} /></label>
        <Field label={tr("Name of the offer (optional)")} maxLength={80} value={label} onChange={(e) => setLabel(e.target.value)} />
        <Field label={tr("Starts")} type="datetime-local" required value={starts} onChange={(e) => setStarts(e.target.value)} />
        <Field label={tr("Ends")} type="datetime-local" required value={ends} onChange={(e) => setEnds(e.target.value)} />
        <p className="text-xs text-muted">{tr("A discount reduces the dish or its size, not the add-ons. Times are the restaurant's own.")}</p>
        <Button type="submit" loading={busy} disabled={!dish}>{tr("Save offer")}</Button>
      </form>
    </Card>
  );
}

function OfferList({ offers, reload }: { offers: Offer[]; reload: () => Promise<unknown> }) {
  const { run, busy } = useAction();
  if (!offers.length) return <Empty>{tr("No offers yet.")}</Empty>;
  return (
    <ul className="grid gap-2">
      {offers.map((o) => (
        <li key={o.id} aria-label={o.dish ?? ""}>
          <Card className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{o.dish}{o.label ? ` · ${o.label}` : ""}</p>
              <p className="text-xs text-muted">{o.starts_at} → {o.ends_at}</p>
            </div>
            {o.percent_off > 0 && <Badge>{tr("{0}% off", o.percent_off)}</Badge>}
            {o.is_special && <Badge>{tr("Today's special")}</Badge>}
            <Badge>{tr(STATES[o.state])}</Badge>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void run(async () => { await api(`/dashboard/offers/${o.id}`, { method: "DELETE" }); await reload(); }, "Offer removed")}>{tr("Remove")}</Button>
          </Card>
        </li>
      ))}
    </ul>
  );
}
