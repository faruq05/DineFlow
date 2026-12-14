import { tr } from "@dineflow/i18n";
import { useMemo, useState, type FormEvent } from "react";
import { formatMoney, restaurant, type MenuItem } from "@dineflow/mocks";
import { useTheme } from "@dineflow/theme";
import { Badge, Button, Chip, Icon, LangSwitch, Photo, Quantity, cx, scene } from "@dineflow/ui";
import { quickStarts } from "../assistant/live";
import type { Tag } from "../assistant/tags";
import { useCart } from "../cart";
import { useMenu } from "../data";
import { FoodVisual } from "../FoodVisual";
import { BillRows, RoundButton, useTableLabel, priceLabel } from "../parts";
import { Marks, WasPrice } from "../marks";

const TAGS: Tag[] = ["vegetarian", "halal", "spicy", "gluten-free"];

interface Props {
  tags: Tag[];
  setTags: (t: Tag[]) => void;
  onOpenItem: (m: MenuItem) => void;
  onAdd: (m: MenuItem) => void;
  onAsk: (text: string) => void;
  /** The assistant's name, or null when the restaurant has switched it off. */
  assistant: string | null;
  onCart: () => void;
  onTrack: (() => void) | null;
  onHome: () => void;
}

/** Screen 2: visual menu with the chef assistant. */
export function MenuScreen({ tags, setTags, onOpenItem, onAdd, onAsk, assistant, onCart, onTrack, onHome }: Props) {
  const { menu, categories, profile } = useMenu();
  const cart = useCart();
  const { theme } = useTheme();
  const table = useTableLabel();
  const [cat, setCat] = useState("");
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.filter((m) =>
      (!cat || q || m.category === cat) &&
      (!q || `${m.name} ${m.description} ${m.tags.join(" ")}`.toLowerCase().includes(q)) &&
      tags.every((t) => m.tags.includes(t)));
  }, [menu, cat, query, tags]);

  const browsing = !cat && !query && tags.length === 0;
  const usedTags = TAGS.filter((t) => menu.some((m) => m.tags.includes(t)));
  // Picks to show first: one available dish with a photo from each category.
  const picks = browsing
    ? categories.flatMap((c) => menu.filter((m) => m.category === c && m.available && m.image).slice(0, 2).slice(-1)).slice(0, 6)
    : [];
  const sections = browsing
    ? categories.map((c) => ({ title: c, items: menu.filter((m) => m.category === c) }))
    : [{ title: query ? tr("Search results") : cat || tr("Matching dishes"), items: visible }];
  const compact = theme.menuStyle === "compact";
  const count = (c: string) => (c ? menu.filter((m) => m.category === c).length : menu.length);
  const cover = (c: string) => menu.find((m) => (!c || m.category === c) && m.image);
  const pick = (c: string) => { setCat(c); setQuery(""); window.scrollTo({ top: 0, behavior: "smooth" }); };

  const filters = usedTags.length > 0 && (
    <>
      {usedTags.map((t) => (
        <Chip key={t} className="h-8 shrink-0 text-xs capitalize" pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{tr(t)}</Chip>
      ))}
      {tags.length > 0 && <Button size="sm" variant="ghost" onClick={() => setTags([])}>{tr("Clear")}</Button>}
    </>
  );

  return (
    <div className="pb-32 lg:pb-12">
      <header className="sticky top-0 z-20 border-b border-line/70 bg-bg/92 backdrop-blur">
        <div className="mx-auto grid max-w-[90rem] gap-3 px-4 py-3 lg:grid-cols-[15rem_minmax(0,1fr)_21rem] lg:items-center lg:gap-8 lg:px-8">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onHome} aria-label={tr("Table details")} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-primary font-display text-lg font-bold text-primary-fg shadow-card">
              {restaurant.name.replace(/^The\s+/i, "").charAt(0)}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-bold leading-tight">{restaurant.name}</p>
              <p className="truncate text-xs text-muted">{table}</p>
            </div>
            <div className="flex items-center gap-2 lg:hidden">
              {cart.shared && cart.diners > 1 && <Badge tone="secondary">{cart.diners}{" "}{tr("diners")}</Badge>}
              {onTrack && <RoundButton label={tr("Track your order")} onClick={onTrack}><Icon name="clock" /></RoundButton>}
              <LangSwitch />
            </div>
          </div>
          <div className="relative">
            <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Search dishes or ingredients")} aria-label={tr("Search the menu")}
              className="h-11 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm shadow-card placeholder:text-muted focus:border-primary" />
          </div>
          <div className="hidden items-center justify-end gap-2 lg:flex">
            {cart.shared && cart.diners > 1 && <Badge tone="secondary">{cart.diners}{" "}{tr("diners at this table")}</Badge>}
            {onTrack && <Button variant="outline" onClick={onTrack}><Icon name="clock" size={16} />{tr("Track order")}</Button>}
            <LangSwitch />
          </div>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:hidden" role="group" aria-label={tr("Menu categories")}>
            {["", ...categories].map((c) => (
              <button key={c || "all"} type="button" aria-pressed={cat === c} onClick={() => pick(c)}
                className={cx("inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border pl-1.5 pr-4 text-sm font-medium transition",
                  cat === c ? "border-fg bg-fg text-bg" : "border-line bg-surface hover:border-primary")}>
                <Thumb item={cover(c)} className="size-8" />{c || tr("All dishes")}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[90rem] gap-6 px-4 pt-4 lg:grid-cols-[15rem_minmax(0,1fr)_21rem] lg:items-start lg:gap-8 lg:px-8 lg:pt-6">
        <nav className="sticky top-24 hidden max-h-[calc(100dvh-7rem)] content-start gap-5 overflow-y-auto pb-4 lg:grid" aria-label={tr("Menu sections")}>
          <ul className="grid gap-1">
            {["", ...categories].map((c) => (
              <li key={c || "all"}>
                <button type="button" aria-pressed={cat === c} onClick={() => pick(c)}
                  className={cx("flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left transition",
                    cat === c ? "bg-primary text-primary-fg shadow-card" : "hover:bg-surface hover:shadow-card")}>
                  <Thumb item={cover(c)} className="size-11" />
                  <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">{c || tr("All dishes")}</span>
                  <span className={cx("font-mono text-xs", cat === c ? "opacity-80" : "text-muted")}>{count(c)}</span>
                </button>
              </li>
            ))}
          </ul>
          {filters && (
            <div className="grid gap-2 border-t border-line pt-4">
              <p className="df-eyebrow text-muted">{tr("Dietary")}</p>
              <div className="flex flex-wrap gap-2" role="group" aria-label={tr("Dietary filters")}>{filters}</div>
            </div>
          )}
        </nav>

        <main className="grid min-w-0 content-start gap-7">
          {browsing && (
            <section aria-label={tr("Welcome")} className="relative isolate flex min-h-40 items-end overflow-hidden rounded-lg bg-fg text-white shadow-pop sm:min-h-52 xl:min-h-60">
              <Photo src={scene("spread")} eager className="absolute inset-0 -z-20 size-full" />
              <div aria-hidden className="df-scrim-side absolute inset-0 -z-10" />
              <div className="grid gap-2 p-5 sm:p-7">
                <p className="df-eyebrow opacity-85">{table}</p>
                <h1 className="max-w-md text-2xl leading-tight sm:text-3xl xl:text-4xl">{profile.tagline || tr("Cooked to order, served at your table.")}</h1>
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs opacity-90 sm:text-sm">
                  <span className="inline-flex items-center gap-1.5"><Icon name="book" size={14} />{menu.length}{" "}{tr("dishes")}</span>
                  {profile.hours && <span className="inline-flex items-center gap-1.5"><Icon name="clock" size={14} />{profile.hours}</span>}
                </p>
              </div>
            </section>
          )}

          {filters && <div className="no-scrollbar -mx-4 -my-3 flex gap-2 overflow-x-auto px-4 py-1 lg:hidden" role="group" aria-label={tr("Dietary filters")}>{filters}</div>}

          {theme.assistantStyle === "inline" && assistant && <ChefCard name={assistant} onAsk={onAsk} />}

          {picks.length > 0 && (
            <section aria-label={tr("From the kitchen")}>
              <SectionTitle eyebrow={tr("A bit of everything")} title={tr("From the kitchen")} />
              <ul className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0">
                {picks.map((m) => (
                  <li key={m.id} className="w-60 shrink-0 snap-start sm:w-auto">
                    <article className="df-lift relative isolate flex h-60 flex-col justify-end overflow-hidden rounded-lg bg-fg text-white shadow-card xl:h-64">
                      <FoodVisual item={m} size="lg" className="absolute inset-0 -z-20 size-full rounded-none" />
                      <div aria-hidden className="df-scrim-low absolute inset-0 -z-10" />
                      <button type="button" onClick={() => onOpenItem(m)} aria-label={tr("Open {0}", m.name)} className="absolute inset-0 cursor-pointer" />
                      <div className="pointer-events-none grid gap-1 p-4">
                        <h3 className="line-clamp-2 text-lg leading-snug">{m.name}</h3>
                        <div className="flex items-center justify-between gap-2">
                          <span className="df-price text-base">{priceLabel(m)}</span>
                          <span className="pointer-events-auto relative"><AddButton item={m} onAdd={onAdd} /></span>
                        </div>
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {visible.length === 0 && <p className="df-card py-12 text-center text-sm text-muted">{tr("Nothing matches. Try clearing a filter.")}</p>}
          {sections.filter((s) => s.items.length > 0).map((s) => (
            <section key={s.title} aria-label={s.title}>
              <SectionTitle title={s.title} eyebrow={tr(s.items.length === 1 ? "{0} dish" : "{0} dishes", s.items.length)} />
              <ul className={cx("grid gap-3 md:gap-4", compact ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3")}>
                {s.items.map((m) => <li key={m.id} className="grid"><DishCard item={m} compact={compact} onOpen={() => onOpenItem(m)} onAdd={onAdd} /></li>)}
              </ul>
            </section>
          ))}
        </main>

        <aside className="sticky top-24 hidden lg:block" aria-label={tr("Table basket")}>
          <div className="df-card flex max-h-[calc(100dvh-7rem)] flex-col gap-4 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg">{cart.shared ? tr("Table basket") : tr("Your basket")}</h2>
              {cart.count > 0 && <Badge tone="primary">{cart.count} {cart.count === 1 ? tr("item") : tr("items")}</Badge>}
            </div>
            {cart.lines.length === 0 ? (
              <div className="grid justify-items-center gap-3 py-4 text-center">
                <Photo src={scene("feast")} className="h-32 w-full rounded-md" />
                <p className="text-sm text-muted">{tr("Nothing here yet. Tap + on a dish to start your table’s order.")}</p>
              </div>
            ) : (
              <>
                <ul className="no-scrollbar grid min-h-24 content-start gap-3 overflow-y-auto">
                  {cart.lines.map((l) => (
                    <li key={l.key} className="flex gap-3">
                      <Thumb item={l.item} className="size-12" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{l.item.name}</p>
                        <p className="truncate text-xs text-muted">{[l.by && !l.mine ? l.by : "", ...l.labels].filter(Boolean).join(" · ")}</p>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <Quantity label={l.item.name} value={l.qty} onChange={(n) => cart.setQty(l.key, n)} />
                          <span className="df-price text-sm">{formatMoney(l.unit * l.qty)}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="shrink-0 rounded-md bg-low p-3"><BillRows totals={cart.totals} format={formatMoney} /></div>
                <Button block size="lg" className="shrink-0" onClick={onCart}>{tr("Review and order")}<Icon name="chevron" size={18} /></Button>
              </>
            )}
            {onTrack && <Button block variant="outline" onClick={onTrack}>{tr("Track your order")}</Button>}
          </div>
        </aside>
      </div>

      {(cart.count > 0 || onTrack) && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
          <button type="button" key={cart.count} onClick={cart.count > 0 ? onCart : onTrack!}
            className="df-bump mx-auto flex w-full max-w-xl cursor-pointer items-center gap-3 rounded-button bg-fg py-3 pl-3 pr-5 text-left text-bg shadow-pop">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-bg/15 font-mono">{cart.count > 0 ? cart.count : <Icon name="clock" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{cart.count > 0 ? (cart.shared ? tr("View shared cart") : tr("View basket")) : tr("Track your order")}</span>
              <span className="block truncate text-xs opacity-75">{table}{cart.shared && cart.diners > 1 ? tr(" · {0} diners", cart.diners) : ""}</span>
            </span>
            {cart.count > 0 && <span className="df-price text-base">{formatMoney(cart.subtotal)}</span>}
          </button>
        </div>
      )}
    </div>
  );
}

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 className="text-xl sm:text-2xl">{title}</h2>
      <span className="df-eyebrow shrink-0 text-muted">{eyebrow}</span>
    </div>
  );
}

function Thumb({ item, className }: { item?: MenuItem; className: string }) {
  if (!item) return <span aria-hidden className={cx("shrink-0 rounded-full bg-high", className)} />;
  return <FoodVisual item={item} round size="sm" className={cx("shrink-0", className)} />;
}

/** A row on phones (text beside the photo), a photo-topped card from tablet up. */
function DishCard({ item, compact, onOpen, onAdd }: { item: MenuItem; compact: boolean; onOpen: () => void; onAdd: (m: MenuItem) => void }) {
  const { favorites, toggleFavorite } = useCart();
  const fav = favorites.has(item.id);
  return (
    <article className={cx("df-card relative flex min-h-36 overflow-hidden", !compact && "md:flex-col", item.available && "df-lift")}>
      <div className={cx("relative order-last w-32 shrink-0 self-stretch sm:w-40", !compact && "md:order-first md:aspect-[4/3] md:w-full md:self-auto")}>
        <FoodVisual item={item} size="md" className={cx("absolute inset-0 size-full rounded-none", !item.available && "opacity-55 grayscale")} />
        <button type="button" onClick={onOpen} disabled={!item.available} aria-hidden tabIndex={-1} className="absolute inset-0 cursor-pointer disabled:cursor-default" />
        <span className="absolute bottom-2 right-2 rounded-full shadow-pop"><AddButton item={item} onAdd={onAdd} /></span>
        <button type="button" aria-pressed={fav} aria-label={fav ? tr("Remove {0} from favorites", item.name) : tr("Save {0} to favorites", item.name)} onClick={() => toggleFavorite(item.id)}
          className={cx("absolute right-2 top-2 grid size-9 cursor-pointer place-items-center rounded-full bg-surface/90 shadow-card transition active:scale-90", fav ? "text-danger" : "text-muted")}>
          <Icon name="heart" size={17} fill={fav ? "currentColor" : "none"} />
        </button>
      </div>
      <button type="button" onClick={onOpen} disabled={!item.available} aria-label={`${item.name}, ${formatMoney(item.price)}${item.available ? "" : ", sold out"}`}
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 p-3.5 text-left disabled:cursor-default">
        <h3 className="text-base leading-snug">{item.name}</h3>
        <p className="line-clamp-2 text-xs leading-relaxed text-muted">{item.description}</p>
        <span className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-1">
          <span className="df-price text-base text-primary">{priceLabel(item)}</span>
          <WasPrice item={item} />
          <Marks item={item} />
          {!item.available && <Badge tone="danger">{tr("Sold out")}</Badge>}
          {item.tags.includes("spicy") && <Badge tone="warning">{tr("Spicy")}</Badge>}
          {item.tags.includes("vegetarian") && <Badge tone="success">{tr("Veg")}</Badge>}
          {item.prepMinutes && <span className="font-mono text-[0.7rem] text-muted">{item.prepMinutes}{" "}{tr("min")}</span>}
        </span>
      </button>
    </article>
  );
}

function AddButton({ item, onAdd }: { item: MenuItem; onAdd: (m: MenuItem) => void }) {
  return (
    <button type="button" onClick={() => onAdd(item)} disabled={!item.available} aria-label={tr("Add {0}", item.name)}
      className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-primary-fg transition hover:scale-110 active:scale-90 disabled:pointer-events-none disabled:opacity-35">
      <Icon name="plus" size={18} />
    </button>
  );
}

function ChefCard({ name, onAsk }: { name: string; onAsk: (text: string) => void }) {
  const [hidden, setHidden] = useState(false);
  const [draft, setDraft] = useState("");
  if (hidden) return <Button variant="soft" className="justify-self-start" onClick={() => setHidden(false)}><Icon name="spark" size={16} />{tr("Ask {0}", name)}</Button>;
  return (
    <section className="df-tint-secondary rounded-lg border border-secondary/25 p-4" aria-label={tr("{0} assistant", name)}>
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-10 place-items-center rounded-full bg-secondary text-secondary-fg"><Icon name="spark" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight">{tr("{0} assistant", name)}</h2>
          <p className="text-xs text-muted">{tr("AI waiter · suggests from this menu")}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>{tr("Hide")}</Button>
      </div>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
        {quickStarts.slice(0, 4).map((q) => (
          <button key={q.prompt} type="button" onClick={() => onAsk(q.prompt)} className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium hover:border-primary hover:text-primary">
            <Icon name={q.icon} size={14} />{q.label}
          </button>
        ))}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); if (draft.trim()) { onAsk(draft.trim()); setDraft(""); } }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={tr("Try “spicy under 500”")} aria-label={tr("Ask {0}", name)}
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm placeholder:text-muted focus:border-primary" />
        <Button type="submit" size="icon" aria-label={tr("Send")} className="size-11" disabled={!draft.trim()}><Icon name="send" size={18} /></Button>
      </form>
    </section>
  );
}
