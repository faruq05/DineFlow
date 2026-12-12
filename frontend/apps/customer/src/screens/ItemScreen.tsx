import { useState } from "react";
import { formatMoney, type MenuItem } from "@dineflow/mocks";
import { Badge, Button, Icon, Quantity, cx } from "@dineflow/ui";
import { unitPrice, type NewLine } from "../cart";
import { FoodVisual } from "../FoodVisual";
import { BottomBar, TopBar, useTableLabel } from "../parts";
import { useCart } from "../cart";

/** Screen 3: portion, add-ons and notes for one dish. */
export function ItemScreen({ item, onBack, onAdd }: { item: MenuItem; onBack: () => void; onAdd: (l: NewLine) => void }) {
  const table = useTableLabel();
  const { favorites, toggleFavorite } = useCart();
  const [qty, setQty] = useState(1);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [showErr, setShowErr] = useState(false);
  const missing = (item.options ?? []).filter((o) => o.required && !choices[o.id]?.length);
  const unit = unitPrice(item, choices);
  const fav = favorites.has(item.id);

  function toggle(oid: string, cid: string, single: boolean) {
    setChoices((s) => {
      const cur = s[oid] ?? [];
      return { ...s, [oid]: single ? [cid] : cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid] };
    });
  }

  return (
    <div className="pb-28">
      <TopBar title="Customize" subtitle={table} onBack={onBack}
        action={
          <button type="button" aria-pressed={fav} aria-label="Favorite" onClick={() => toggleFavorite(item.id)}
            className={cx("grid size-11 cursor-pointer place-items-center rounded-full border border-line bg-surface", fav ? "text-danger" : "text-muted")}>
            <Icon name="heart" fill={fav ? "currentColor" : "none"} />
          </button>
        } />
      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-5 md:grid-cols-2 md:gap-10">
        <div className="grid content-start gap-4 md:sticky md:top-24 md:self-start">
          <FoodVisual item={item} round size="lg" className="mx-auto size-56 border-8 border-surface shadow-pop sm:size-72 md:size-full md:max-w-sm md:aspect-square" />
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-3xl leading-tight">{item.name}</h2>
            <span className="df-price shrink-0 text-xl text-primary">{formatMoney(item.price)}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {item.prepMinutes && <Badge tone="neutral">{item.prepMinutes} mins</Badge>}
            {item.calories && <Badge tone="neutral">{item.calories} kcal</Badge>}
            {item.tags.map((t) => <Badge key={t} tone="secondary" className="capitalize">{t}</Badge>)}
          </div>
          <p className="text-muted">{item.description}</p>
        </div>

        <div className="grid content-start gap-5">
          {(item.options ?? []).map((o) => (
            <fieldset key={o.id} className="df-card p-4">
              <legend className="float-left mb-3 flex w-full items-center justify-between gap-2 font-display text-lg font-bold">
                {o.label}{o.required ? <Badge tone="primary">Required</Badge> : <span className="font-sans text-xs font-normal text-muted">Optional</span>}
              </legend>
              <div className={cx("clear-both grid gap-2", o.required && o.choices.length <= 3 && "grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]")}>
                {o.choices.map((c) => {
                  const on = !!choices[o.id]?.includes(c.id);
                  const tile = o.required && o.choices.length <= 3;
                  return (
                    <label key={c.id} className={cx("cursor-pointer rounded-md border p-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
                      on ? "border-primary bg-primary/10" : "border-line hover:border-primary/60",
                      tile ? "grid justify-items-center gap-1 text-center" : "flex items-center gap-3")}>
                      <input type={o.required ? "radio" : "checkbox"} name={o.id} checked={on} onChange={() => toggle(o.id, c.id, o.required)}
                        className={tile ? "sr-only" : "size-4 accent-[var(--df-primary)]"} />
                      <span className={cx("text-sm font-medium", !tile && "flex-1")}>{c.label}</span>
                      <span className="df-price text-xs text-muted">{c.price ? `+${formatMoney(c.price)}` : "Included"}</span>
                    </label>
                  );
                })}
              </div>
              {showErr && missing.some((m) => m.id === o.id) && <p role="alert" className="mt-2 text-xs text-danger">Please choose one: {o.label}</p>}
            </fieldset>
          ))}
          <label className="df-card grid gap-2 p-4">
            <span className="font-display text-lg font-bold">Special instructions</span>
            <textarea rows={3} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Allergies, less spice, no onions…"
              className="resize-none rounded-md border border-line bg-bg p-3 text-sm placeholder:text-muted focus:border-primary" />
          </label>
        </div>
      </main>
      <BottomBar>
        <Quantity label={item.name} value={qty} min={1} onChange={setQty} />
        <Button size="lg" className="flex-1" disabled={!item.available} onClick={() => (missing.length ? setShowErr(true) : onAdd({ item, qty, choices, note: note.trim() }))}>
          {item.available ? `Add to basket · ${formatMoney(unit * qty)}` : "Sold out"}
        </Button>
      </BottomBar>
    </div>
  );
}
