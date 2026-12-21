import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { formatMoney, togglePick, type MenuItem, type OptionGroup } from "@dineflow/mocks";
import { Badge, Button, Icon, Quantity, cx } from "@dineflow/ui";
import { unitPrice, useCart, type NewLine } from "../cart";
import { FoodVisual } from "../FoodVisual";
import { useMenu } from "../data";
import { BottomBar, useTableLabel, priceLabel } from "../parts";
import { Marks, WasPrice } from "../marks";

const SPICE = { none: "Not spicy", mild: "Mild", medium: "Medium", hot: "Hot" } as const;

/** Says how many to pick, when it is not simply "one" or "any". */
function pickHint({ min, max }: OptionGroup) {
  if (min === 1 && max === 1) return null;
  if (min > 0 && max !== null) return min === max ? tr("Pick {0}", min) : tr("Pick {0} to {1}", min, max);
  if (min > 1) return tr("Pick at least {0}", min);
  return max !== null ? tr("Pick up to {0}", max) : null;
}

/** Screen 3: portion, add-ons and notes for one dish. */
export function ItemScreen({ item, onBack, onAdd, onOpenItem }: { item: MenuItem; onBack: () => void; onAdd: (l: NewLine) => void; onOpenItem: (m: MenuItem) => void }) {
  const table = useTableLabel();
  const { menu } = useMenu();
  const pairings = menu.filter((m) => m.available && m.id !== item.id && m.category !== item.category && ["Drinks", "Desserts", "Starters"].includes(m.category)).slice(0, 3);
  const { favorites, toggleFavorite } = useCart();
  const [qty, setQty] = useState(1);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [showErr, setShowErr] = useState(false);
  const missing = (item.options ?? []).filter((o) => (choices[o.id]?.length ?? 0) < o.min);
  const unit = unitPrice(item, choices);
  const fav = favorites.has(item.id);

  return (
    <div className="pb-28">
      <div className="mx-auto grid max-w-6xl lg:grid-cols-[1.15fr_1fr] lg:items-start lg:gap-10 lg:px-8 lg:pt-6">
        <div className="grid content-start gap-4 lg:sticky lg:top-6">
          <div className="relative h-72 sm:h-96 lg:h-[28rem]">
            <FoodVisual item={item} size="lg" className="size-full rounded-none lg:rounded-lg lg:shadow-pop" />
            <div className="absolute inset-x-3 top-3 flex justify-between">
              <button type="button" aria-label={tr("Back")} onClick={onBack} className="grid size-11 cursor-pointer place-items-center rounded-full bg-surface/95 shadow-pop"><Icon name="back" /></button>
              <button type="button" aria-pressed={fav} aria-label={tr("Favorite")} onClick={() => toggleFavorite(item.id)}
                className={cx("grid size-11 cursor-pointer place-items-center rounded-full bg-surface/95 shadow-pop", fav ? "text-danger" : "text-muted")}>
                <Icon name="heart" fill={fav ? "currentColor" : "none"} />
              </button>
            </div>
          </div>
          <div className="relative -mt-9 grid gap-3 rounded-t-[1.75rem] bg-bg px-4 pt-5 lg:mt-0 lg:rounded-none lg:bg-transparent lg:px-0 lg:pt-0">
            <p className="df-eyebrow text-muted">{[item.category, table].filter(Boolean).join(" · ")}</p>
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-3xl leading-tight lg:text-4xl">{item.name}</h1>
              <span className="df-price shrink-0 text-2xl text-primary">{priceLabel(item)}</span>
            </div>
            <p className="text-base text-muted">{item.description}</p>
            <p className="flex flex-wrap items-center gap-2"><WasPrice item={item} /><Marks item={item} /></p>
            {item.sellingPoint && <p className="text-sm font-medium">{item.sellingPoint}</p>}
            {!!item.includes?.length && <p className="text-sm"><span className="font-semibold">{tr("Includes")}:</span>{" "}{item.includes.map((x) => `${x.qty} × ${x.name}`).join(", ")}</p>}
            {!!item.ingredients?.length && <p className="text-sm"><span className="font-semibold">{tr("Ingredients")}:</span>{" "}{item.ingredients.join(", ")}</p>}
            {item.spiceLevel && <p className="text-sm"><span className="font-semibold">{tr("Spice level")}:</span>{" "}{tr(SPICE[item.spiceLevel])}</p>}
            {!!item.dietary?.length && <p className="flex flex-wrap gap-1">{item.dietary.map((d) => <Badge key={d}>{tr(d.charAt(0).toUpperCase() + d.slice(1))}</Badge>)}</p>}
            {!!item.allergens?.length && <p className="text-sm"><span className="font-semibold">{tr("Allergens:")}</span>{" "}{item.allergens.map((a) => tr(a)).join(", ")}</p>}
            {item.allergensMissing && <p role="note" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">{tr("Allergen information has not been recorded for this dish. If you have an allergy, ask a member of staff before ordering.")}</p>}
            <div className="flex flex-wrap gap-2">
              {item.prepMinutes && <Badge tone="neutral">{item.prepMinutes}{" "}{tr("mins")}</Badge>}
              {item.calories && <Badge tone="neutral">{item.calories}{" "}{tr("kcal")}</Badge>}
              {item.tags.map((t) => <Badge key={t} tone="secondary" className="capitalize">{tr(t)}</Badge>)}
            </div>
          </div>
        </div>

        <div className="grid content-start gap-5 px-4 pt-5 lg:px-0 lg:pt-0">
          {(item.options ?? []).map((o) => (
            <fieldset key={o.id} className="df-card p-4">
              <legend className="float-left mb-3 flex w-full items-center justify-between gap-2 font-display text-lg font-bold">
                {o.label}{o.min > 0 ? <Badge tone="primary">{tr("Required")}</Badge> : <span className="font-sans text-xs font-normal text-muted">{tr("Optional")}</span>}
              </legend>
              {pickHint(o) && <p className="clear-both -mt-2 mb-2 text-xs text-muted">{pickHint(o)}</p>}
              <div className={cx("clear-both grid gap-2", o.min === 1 && o.max === 1 && o.choices.length <= 3 && "grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]")}>
                {o.choices.map((c) => {
                  const on = !!choices[o.id]?.includes(c.id);
                  const single = o.min === 1 && o.max === 1;
                  const tile = single && o.choices.length <= 3;
                  return (
                    <label key={c.id} className={cx("cursor-pointer rounded-md border p-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
                      on ? "border-primary bg-primary/10" : "border-line hover:border-primary/60",
                      tile ? "grid justify-items-center gap-1 text-center" : "flex items-center gap-3")}>
                      <input type={single ? "radio" : "checkbox"} name={o.id} checked={on} onChange={() => setChoices((s) => togglePick(s, o, c.id))}
                        className={tile ? "sr-only" : "size-4 accent-[var(--df-primary)]"} />
                      <span className={cx("text-sm font-medium", !tile && "flex-1")}>{c.label}</span>
                      <span className="df-price text-xs text-muted">{o.priceMode === "base" ? formatMoney(c.price) : c.price ? `+${formatMoney(c.price)}` : tr("Included")}</span>
                    </label>
                  );
                })}
              </div>
              {showErr && missing.some((m) => m.id === o.id) && <p role="alert" className="mt-2 text-xs text-danger">{tr("Please choose:")}{" "}{o.label}</p>}
            </fieldset>
          ))}
          <label className="df-card grid gap-2 p-4">
            <span className="font-display text-lg font-bold">{tr("Special instructions")}</span>
            <textarea rows={3} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr("Allergies, less spice, no onions…")}
              className="resize-none rounded-md border border-line bg-bg p-3 text-sm placeholder:text-muted focus:border-primary" />
          </label>
          {pairings.length > 0 && (
            <section aria-label={tr("Goes well with")}>
              <h2 className="mb-2 text-lg">{tr("Goes well with")}</h2>
              <ul className="grid grid-cols-3 gap-3">
                {pairings.map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => onOpenItem(m)} className="df-card df-lift grid w-full cursor-pointer overflow-hidden text-left">
                      <span className="block aspect-[4/3]"><FoodVisual item={m} className="size-full rounded-none" /></span>
                      <span className="grid gap-0.5 p-2.5">
                        <span className="truncate text-xs font-semibold">{m.name}</span>
                        <span className="df-price text-xs text-primary">{priceLabel(m)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      <BottomBar>
        <Quantity label={item.name} value={qty} min={1} onChange={setQty} />
        <Button size="lg" className="flex-1" disabled={!item.available} onClick={() => (missing.length ? setShowErr(true) : onAdd({ item, qty, choices, note: note.trim() }))}>
          {item.available ? tr("Add to basket · {0}", formatMoney(unit * qty)) : tr("Sold out")}
        </Button>
      </BottomBar>
    </div>
  );
}
