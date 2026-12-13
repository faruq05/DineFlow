import { tr } from "@dineflow/i18n";
import { useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { formatMoney, dishPrice, missingGroup, togglePick } from "@dineflow/mocks";
import { Button, Card, Chip, Icon, Quantity, Sheet, cx } from "@dineflow/ui";
import { activeOptions, api, newKey, type Category, type Dish, type Table } from "../api";
import { DishThumb, Empty, PageHeader, Pills, tableNo, useAction, useLoad } from "../kit";

interface Line { key: string; dish: Dish; qty: number; choices: Record<string, string[]>; note: string; unit: number }

const priceOf = (d: Dish, choices: Record<string, string[]>) => dishPrice(d.price_minor, activeOptions(d), choices);

export function TakeOrder() {
  const go = useNavigate();
  const [params] = useSearchParams();
  const [tables] = useLoad<Table[]>("/dashboard/tables");
  const [menu] = useLoad<Category[]>("/dashboard/menu");
  const [tableId, setTableId] = useState(Number(params.get("table")) || 0);
  const [cat, setCat] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState<Dish | null>(null);
  const { run, busy } = useAction();
  const attempt = useRef<{ sig: string; key: string }>(undefined);

  const open = (tables ?? []).filter((t) => t.is_active).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const table = open.find((t) => t.id === tableId);
  const dishes = (menu ?? []).filter((c) => c.is_active && (!cat || c.id === cat)).flatMap((c) => c.items);
  const total = lines.reduce((n, l) => n + l.qty * l.unit, 0);

  function add(dish: Dish, choices: Record<string, string[]> = {}, note = "") {
    const key = JSON.stringify([dish.id, choices, note]);
    setLines((list) => list.some((l) => l.key === key)
      ? list.map((l) => (l.key === key ? { ...l, qty: Math.min(20, l.qty + 1) } : l))
      : [...list, { key, dish, qty: 1, choices, note, unit: priceOf(dish, choices) }]);
  }

  async function send() {
    const body = { table_id: tableId, lines: lines.map((l) => ({ item_id: l.dish.public_id, qty: l.qty, choices: l.choices, note: l.note || null })) };
    const sig = JSON.stringify(body);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: newKey() };
    const ok = await run(() => api("/dashboard/orders", { method: "POST", body, headers: { "Idempotency-Key": attempt.current!.key } }), "Order sent to the kitchen");
    if (ok) { attempt.current = undefined; setLines([]); go("/kitchen"); }
  }

  return (
    <section>
      <PageHeader title={tr("Take an order")} subtitle={tr("For guests who would rather order with you")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_22rem] xl:items-start">
        <div className="grid min-w-0 content-start gap-3">
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1 sm:flex-wrap" role="group" aria-label={tr("Table")}>
            {open.map((t) => (
              <button key={t.id} type="button" aria-pressed={tableId === t.id} onClick={() => setTableId(t.id)}
                className={cx("h-12 min-w-16 shrink-0 cursor-pointer rounded-md border px-3 font-display font-bold", tableId === t.id ? "border-primary bg-primary text-primary-fg" : "border-line bg-surface hover:border-primary")}>
                {tableNo(t.name)}
              </button>
            ))}
          </div>
          <Pills label={tr("Categories")} value={cat} onChange={setCat}
            items={[{ value: 0, label: tr("All") }, ...(menu ?? []).filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name_en }))]} />
          {menu && dishes.length === 0 && <Empty icon="book">{tr("No dishes here yet.")}</Empty>}
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            {dishes.map((d) => (
              <li key={d.id}>
                <button type="button" disabled={!d.is_available} onClick={() => (activeOptions(d).length ? setPicking(d) : add(d))}
                  className="df-card df-lift grid h-full w-full cursor-pointer content-start overflow-hidden text-left disabled:cursor-default disabled:opacity-50">
                  <span className="relative block">
                    <DishThumb dish={d} className="aspect-[4/3] w-full rounded-none text-4xl" />
                    <span className="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-primary text-primary-fg shadow-pop"><Icon name="plus" size={16} /></span>
                  </span>
                  <span className="grid gap-0.5 p-2.5">
                    <span className="truncate text-sm font-medium">{d.name_en}</span>
                    <span className="df-price text-sm text-primary">{d.is_available ? formatMoney(d.price_minor) : tr("Sold out")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <Card id="ticket" className="grid scroll-mt-20 gap-3 p-4 xl:sticky xl:top-20">
          <h2 className="text-lg">{table ? tr("Table {0} ticket", tableNo(table.name)) : tr("Ticket")}</h2>
          {lines.length === 0 && <p className="text-sm text-muted">{tr("Tap dishes to add them.")}</p>}
          <ul className="grid gap-3">
            {lines.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-2">
                <DishThumb dish={l.dish} className="size-12" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.dish.name_en}</p>
                  <p className="truncate text-xs text-muted">
                    {activeOptions(l.dish).flatMap((o) => o.choices.filter((c) => l.choices[o.id]?.includes(c.id)).map((c) => c.label)).concat(l.note ? [l.note] : []).join(", ")}
                  </p>
                  <p className="df-price text-xs">{formatMoney(l.unit * l.qty)}</p>
                </div>
                <Quantity label={l.dish.name_en} value={l.qty} max={20} onChange={(n) => setLines((list) => (n ? list.map((x) => (x.key === l.key ? { ...x, qty: n } : x)) : list.filter((x) => x.key !== l.key)))} />
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-line pt-3 text-sm"><span className="text-muted">{tr("Subtotal, before charges")}</span><span className="df-price">{formatMoney(total)}</span></div>
          <Button size="lg" block loading={busy} disabled={!table || lines.length === 0} onClick={() => void send()}>
            {table ? tr("Send order to kitchen") : tr("Choose a table first")}
          </Button>
        </Card>
      </div>
      {lines.length > 0 && (
        <a href="#ticket" className="fixed inset-x-3 bottom-20 z-10 flex items-center justify-between rounded-button bg-fg px-5 py-3 text-sm font-semibold text-bg shadow-pop xl:hidden">
          <span>{tr("View ticket ·")}{" "}{lines.reduce((n, l) => n + l.qty, 0)}{" "}{tr("dishes")}</span><span className="df-price">{formatMoney(total)}</span>
        </a>
      )}
      <OptionSheet key={picking?.id ?? 0} dish={picking} onClose={() => setPicking(null)} onAdd={(c, n) => { add(picking!, c, n); setPicking(null); }} />
    </section>
  );
}

function OptionSheet({ dish, onClose, onAdd }: { dish: Dish | null; onClose: () => void; onAdd: (c: Record<string, string[]>, note: string) => void }) {
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const groups = dish ? activeOptions(dish) : [];
  const missing = missingGroup(groups, choices);
  return (
    <Sheet open={!!dish} onClose={onClose} title={dish?.name_en ?? tr("Options")}
      footer={dish && <Button block size="lg" disabled={!!missing} onClick={() => onAdd(choices, note.trim())}>
        {missing ? tr("Choose {0}", missing.label) : tr("Add · {0}", formatMoney(priceOf(dish, choices)))}
      </Button>}>
      <div className="grid gap-4">
        {!!dish?.allergen_names.length && <p className="text-sm"><span className="font-semibold">{tr("Allergens:")}</span>{" "}{dish.allergen_names.map((a) => tr(a)).join(", ")}</p>}
        {groups.map((o) => (
          <fieldset key={o.id} className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{o.label}{o.min > 0 ? tr(" (required)") : ""}</legend>
            <div className="flex flex-wrap gap-2">
              {o.choices.map((c) => (
                <Chip key={c.id} pressed={!!choices[o.id]?.includes(c.id)} onClick={() => setChoices((s) => togglePick(s, o, c.id))}>
                  {c.label}{o.priceMode === "base" ? ` ${formatMoney(c.price)}` : c.price ? ` +${formatMoney(c.price)}` : ""}
                </Chip>
              ))}
            </div>
          </fieldset>
        ))}
        <label className="grid gap-1 text-sm font-medium">{tr("Note for the kitchen")}
          <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className="h-11 rounded-md border border-line bg-surface px-3 font-normal focus:border-primary" />
        </label>
      </div>
    </Sheet>
  );
}
