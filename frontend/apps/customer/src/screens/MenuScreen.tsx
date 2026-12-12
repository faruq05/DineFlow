import { useMemo, useState, type FormEvent } from "react";
import { formatMoney, restaurant, type MenuItem } from "@dineflow/mocks";
import { useTheme } from "@dineflow/theme";
import { Badge, Button, Chip, Icon, ThemeDrawer, cx } from "@dineflow/ui";
import { quickStarts } from "../assistant/brain";
import type { Tag } from "../assistant/engine";
import { useCart } from "../cart";
import { useMenu } from "../data";
import { FoodVisual } from "../FoodVisual";
import { RoundButton, useTableLabel } from "../parts";

const TAGS: Tag[] = ["vegetarian", "halal", "spicy", "gluten-free"];
const ICONS: Record<string, string> = { Starters: "🥟", Mains: "🍽️", Desserts: "🍰", Drinks: "🍹" };
const needsChoice = (m: MenuItem) => !!m.options?.some((o) => o.required);

interface Props {
  tags: Tag[];
  setTags: (t: Tag[]) => void;
  onOpenItem: (m: MenuItem) => void;
  onAdd: (m: MenuItem) => void;
  onAsk: (text: string) => void;
  onCart: () => void;
  onTrack: (() => void) | null;
  onHome: () => void;
}

/** Screen 2: visual menu with the chef assistant. */
export function MenuScreen({ tags, setTags, onOpenItem, onAdd, onAsk, onCart, onTrack, onHome }: Props) {
  const { token, menu, categories } = useMenu();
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
  const signature = browsing ? menu.find((m) => m.available && needsChoice(m)) ?? menu.find((m) => m.available) : undefined;
  const rest = visible.filter((m) => m.id !== signature?.id);
  const usedTags = TAGS.filter((t) => menu.some((m) => m.tags.includes(t)));

  return (
    <div className="pb-32 lg:pb-12">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/92 backdrop-blur">
        <div className="mx-auto grid max-w-6xl gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onHome} aria-label="Table details" className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-primary font-display text-lg font-bold text-primary-fg">
              {restaurant.name.replace(/^The\s+/i, "").charAt(0)}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-bold leading-tight">{restaurant.name}</p>
              <p className="truncate text-xs text-muted">{table}</p>
            </div>
            {cart.shared && cart.diners > 1 && <Badge tone="secondary">{cart.diners} diners</Badge>}
            {onTrack && <RoundButton label="Track your order" onClick={onTrack}><Icon name="clock" /></RoundButton>}
            {!token && <ThemeDrawer />}
          </div>
          <div className="relative">
            <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dishes or ingredients" aria-label="Search the menu"
              className="h-11 w-full rounded-full border border-line bg-surface pl-11 pr-4 text-sm placeholder:text-muted focus:border-primary" />
          </div>
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Menu categories">
            {["", ...categories].map((c) => (
              <button key={c || "all"} type="button" aria-pressed={cat === c} onClick={() => { setCat(c); setQuery(""); }}
                className={cx("inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium transition",
                  cat === c ? "border-fg bg-fg text-bg" : "border-line bg-surface hover:border-primary")}>
                <span aria-hidden>{c ? ICONS[c] ?? "🍽️" : "✨"}</span>{c || "All dishes"}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 pt-4 lg:grid-cols-[1fr_20rem]">
        <main className="grid min-w-0 content-start gap-6">
          {theme.assistantStyle === "inline" && <ChefCard onAsk={onAsk} />}

          {usedTags.length > 0 && (
            <div className="no-scrollbar -mx-4 -my-2 flex gap-2 overflow-x-auto px-4 py-1" role="group" aria-label="Dietary filters">
              {usedTags.map((t) => (
                <Chip key={t} className="h-8 text-xs capitalize" pressed={tags.includes(t)} onClick={() => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t])}>{t}</Chip>
              ))}
              {tags.length > 0 && <Button size="sm" variant="ghost" onClick={() => setTags([])}>Clear</Button>}
            </div>
          )}

          {signature && (
            <section aria-label="Chef's signature">
              <h2 className="mb-3 text-xl">Chef’s signature</h2>
              <article className="df-card overflow-hidden md:grid md:grid-cols-[1.1fr_1fr]">
                <button type="button" onClick={() => onOpenItem(signature)} className="relative block w-full cursor-pointer" aria-label={`Details for ${signature.name}`}>
                  <FoodVisual item={signature} size="lg" className="h-52 w-full rounded-none md:h-full md:min-h-64" />
                  <Badge tone="accent" className="absolute left-3 top-3 bg-surface">Recommended{signature.tags.includes("gluten-free") && " · GF"}</Badge>
                </button>
                <div className="grid content-center gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-2xl leading-tight">{signature.name}</h3>
                    <span className="df-price shrink-0 text-lg text-primary">{formatMoney(signature.price)}</span>
                  </div>
                  <Facts item={signature} />
                  <p className="text-sm text-muted">{signature.description}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" onClick={() => onOpenItem(signature)}>Customize</Button>
                    <Button onClick={() => onAdd(signature)}><Icon name="plus" size={16} />Add to basket</Button>
                  </div>
                </div>
              </article>
            </section>
          )}

          <section aria-label="Dishes">
            <h2 className="mb-3 text-xl">{query ? "Search results" : cat || (browsing ? "Popular at your table" : "Matching dishes")}</h2>
            {rest.length === 0 && <p className="df-card py-12 text-center text-sm text-muted">Nothing matches. Try clearing a filter.</p>}
            {theme.menuStyle === "compact" ? (
              <ul className="df-card divide-y divide-line">
                {rest.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 p-3">
                    <button type="button" onClick={() => onOpenItem(m)} disabled={!m.available} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left disabled:cursor-default">
                      <FoodVisual item={m} round size="sm" className={cx("size-14", !m.available && "opacity-50 grayscale")} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{m.name}</span>
                        <span className="block truncate text-xs text-muted">{m.available ? m.description : "Sold out"}</span>
                        <span className="df-price text-sm text-primary">{formatMoney(m.price)}</span>
                      </span>
                    </button>
                    <AddButton item={m} onAdd={onAdd} />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-10 pt-8 md:grid-cols-3">
                {rest.map((m) => <PlateCard key={m.id} item={m} onOpen={() => onOpenItem(m)} onAdd={onAdd} />)}
              </div>
            )}
          </section>
        </main>

        <aside className="hidden lg:block" aria-label="Table basket">
          <div className="df-card sticky top-48 grid gap-3 p-4">
            <h2 className="text-lg">{cart.shared ? "Table basket" : "Basket"}</h2>
            {cart.lines.length === 0 && <p className="text-sm text-muted">Nothing here yet. Add a dish to start.</p>}
            <ul className="grid max-h-72 gap-2 overflow-y-auto">
              {cart.lines.map((l) => (
                <li key={l.key} className="flex justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{l.qty}× {l.item.name}{l.by && !l.mine && <span className="text-muted"> · {l.by}</span>}</span>
                  <span className="df-price">{formatMoney(l.unit * l.qty)}</span>
                </li>
              ))}
            </ul>
            {cart.count > 0 && <Button block onClick={onCart}>View basket · {formatMoney(cart.subtotal)}</Button>}
            {onTrack && <Button block variant="outline" onClick={onTrack}>Track your order</Button>}
          </div>
        </aside>
      </div>

      {(cart.count > 0 || onTrack) && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:hidden">
          <button type="button" key={cart.count} onClick={cart.count > 0 ? onCart : onTrack!}
            className="df-bump mx-auto flex w-full max-w-xl cursor-pointer items-center gap-3 rounded-button bg-fg py-3 pl-3 pr-5 text-left text-bg shadow-pop">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-bg/15 font-mono">{cart.count > 0 ? cart.count : <Icon name="clock" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{cart.count > 0 ? (cart.shared ? "View shared cart" : "View basket") : "Track your order"}</span>
              <span className="block truncate text-xs opacity-75">{table}{cart.shared && cart.diners > 1 ? ` · ${cart.diners} diners` : ""}</span>
            </span>
            {cart.count > 0 && <span className="df-price text-base">{formatMoney(cart.subtotal)}</span>}
          </button>
        </div>
      )}
    </div>
  );
}

function Facts({ item }: { item: MenuItem }) {
  const facts = [item.calories && `${item.calories} kcal`, item.prepMinutes && `${item.prepMinutes} mins`, ...item.tags].filter(Boolean);
  if (!facts.length) return null;
  return <p className="font-mono text-xs capitalize text-muted">{facts.join(" · ")}</p>;
}

function AddButton({ item, onAdd }: { item: MenuItem; onAdd: (m: MenuItem) => void }) {
  return (
    <button type="button" onClick={() => onAdd(item)} disabled={!item.available} aria-label={`Add ${item.name}`}
      className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-primary text-primary-fg transition hover:scale-110 active:scale-90 disabled:pointer-events-none disabled:opacity-35">
      <Icon name="plus" size={18} />
    </button>
  );
}

/** Card with the dish plate overhanging the top edge. */
function PlateCard({ item, onOpen, onAdd }: { item: MenuItem; onOpen: () => void; onAdd: (m: MenuItem) => void }) {
  const { favorites, toggleFavorite } = useCart();
  const fav = favorites.has(item.id);
  return (
    <article className={cx("df-card relative flex flex-col p-3 pt-0 transition duration-200", item.available && "hover:-translate-y-1 hover:shadow-pop")}>
      <button type="button" onClick={onOpen} disabled={!item.available} className="flex cursor-pointer flex-col items-center text-center disabled:cursor-default"
        aria-label={`${item.name}, ${formatMoney(item.price)}${item.available ? "" : ", sold out"}`}>
        <FoodVisual item={item} round className={cx("-mt-8 size-28 border-4 border-surface shadow-card sm:size-32", !item.available && "opacity-60 grayscale")} />
        <h3 className="mt-2 line-clamp-2 text-base leading-snug">{item.name}</h3>
        <p className="line-clamp-2 min-h-[2.5em] text-xs text-muted">{item.description}</p>
      </button>
      <div className="mt-1.5 flex min-h-5 flex-wrap justify-center gap-1">
        {!item.available && <Badge tone="danger">Sold out</Badge>}
        {item.tags.includes("spicy") && <Badge tone="warning">Spicy</Badge>}
        {item.tags.includes("vegetarian") && <Badge tone="success">Veg</Badge>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="df-price text-base text-primary">{formatMoney(item.price)}</span>
        <AddButton item={item} onAdd={onAdd} />
      </div>
      <button type="button" aria-pressed={fav} aria-label={fav ? `Remove ${item.name} from favorites` : `Save ${item.name} to favorites`} onClick={() => toggleFavorite(item.id)}
        className={cx("absolute right-2 top-2 grid size-8 cursor-pointer place-items-center rounded-full transition active:scale-90", fav ? "text-danger" : "text-muted")}>
        <Icon name="heart" size={18} fill={fav ? "currentColor" : "none"} />
      </button>
    </article>
  );
}

function ChefCard({ onAsk }: { onAsk: (text: string) => void }) {
  const [hidden, setHidden] = useState(false);
  const [draft, setDraft] = useState("");
  if (hidden) return <Button variant="soft" className="justify-self-start" onClick={() => setHidden(false)}><Icon name="spark" size={16} />Ask Chef AI</Button>;
  return (
    <section className="rounded-lg border border-line bg-low p-4" aria-label="Chef AI assistant">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-10 place-items-center rounded-full bg-secondary text-secondary-fg"><Icon name="spark" size={18} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight">Chef AI assistant</h2>
          <p className="text-xs text-muted">Demo helper · suggests from this menu</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setHidden(true)}>Hide</Button>
      </div>
      <p className="mt-3 w-fit max-w-full rounded-lg rounded-tl-sm bg-surface px-4 py-2.5 text-sm shadow-card">Hello! Tell me what you feel like and I’ll find it on the menu.</p>
      <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
        {quickStarts.slice(0, 4).map((q) => (
          <button key={q.prompt} type="button" onClick={() => onAsk(q.prompt)} className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-medium hover:border-primary hover:text-primary">
            <Icon name={q.icon} size={14} />{q.label}
          </button>
        ))}
      </div>
      <form className="mt-3 flex gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); if (draft.trim()) { onAsk(draft.trim()); setDraft(""); } }}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Try “spicy under 500”" aria-label="Ask Chef AI"
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-surface px-4 text-sm placeholder:text-muted focus:border-primary" />
        <Button type="submit" size="icon" aria-label="Send" className="size-11" disabled={!draft.trim()}><Icon name="send" size={18} /></Button>
      </form>
    </section>
  );
}
