import { useMemo, useState } from "react";
import { AppBackdrop, Badge, Button, Chip, ThemeDrawer, Tabs, useToast } from "@dineflow/ui";
import { categories, formatMoney, menu, restaurant, type MenuItem } from "@dineflow/mocks";
import { Assistant } from "./assistant/Assistant";
import type { Tag } from "./assistant/engine";
import { CartSheet, type Placed } from "./CartSheet";
import { ItemSheet } from "./ItemSheet";
import { MenuCard } from "./MenuCard";
import { useCart } from "./cart";

const TAGS: Tag[] = ["vegetarian", "halal", "spicy", "gluten-free"];
const ICONS: Record<string, string> = { Starters: "🥖", Mains: "🍔", Desserts: "🍰", Drinks: "🍋" };

export function App() {
  const toast = useToast();
  const cart = useCart();
  const [cat, setCat] = useState<string>(categories[0]);
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [picked, setPicked] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);

  const visible = useMemo(() => menu.filter((m) =>
    (query ? true : m.category === cat) &&
    m.name.toLowerCase().includes(query.toLowerCase()) &&
    tags.every((t) => m.tags.includes(t))), [cat, query, tags]);

  function quickAdd(m: MenuItem) {
    if (m.options?.some((o) => o.required)) return setPicked(m); // required choices must be made first
    cart.add({ item: m, qty: 1, choices: {}, note: "", unit: m.price });
    toast(`${m.name} added`);
  }

  return (
    <div className="mx-auto min-h-dvh max-w-3xl pb-32">
      <AppBackdrop />
      <header className="z-20 px-4 pb-3 pt-4 sm:sticky sm:top-0">
        <div className="df-glass -mx-1 grid gap-3 rounded-[calc(var(--df-radius-lg)+4px)] px-4 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-muted">{restaurant.name} · {restaurant.branch} · Table T4</p>
              <h1 className="mt-0.5 text-xl leading-tight sm:text-2xl">What would you like <span className="text-primary">today?</span></h1>
            </div>
            <div className="flex items-center gap-2">
              {placed && <Badge tone="primary">{placed.number}</Badge>}
              <ThemeDrawer />
            </div>
          </div>
          <div className="relative">
            <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">⌕</span>
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the menu" aria-label="Search the menu"
              className="df-glass-inner h-11 w-full rounded-full pl-10 pr-4 text-sm placeholder:text-muted focus:border-primary" />
          </div>
          <Tabs label="Menu categories" value={cat} onChange={(c) => { setCat(c); setQuery(""); }}
            items={categories.map((c) => ({ id: c, label: c, icon: ICONS[c] }))} />
          <div className="no-scrollbar flex gap-2 overflow-x-auto" role="group" aria-label="Dietary filters">
            {TAGS.map((t) => (
              <Chip key={t} className="h-8 text-xs" pressed={tags.includes(t)} onClick={() => setTags((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>{t}</Chip>
            ))}
            {tags.length > 0 && <Button size="sm" variant="ghost" onClick={() => setTags([])}>Clear</Button>}
          </div>
        </div>
      </header>

      <main id={`panel-${cat}`} role="tabpanel" aria-labelledby={`tab-${cat}`} className="grid grid-cols-2 gap-3 px-4 pt-2 sm:grid-cols-3">
        {visible.length === 0 && <p className="col-span-full py-16 text-center text-sm text-muted">Nothing matches. Try clearing a filter.</p>}
        {visible.map((m) => <MenuCard key={m.id} item={m} onOpen={() => setPicked(m)} onQuickAdd={() => quickAdd(m)} />)}
      </main>

      {(cart.count > 0 || placed) && (
        <div className="df-sheet-in fixed inset-x-0 bottom-0 z-30 mx-auto max-w-3xl p-4">
          <Button size="lg" block onClick={() => setCartOpen(true)} className="justify-between shadow-pop">
            <span>{placed && cart.count === 0 ? "Track your order" : `View cart · ${cart.count}`}</span>
            {cart.count > 0 && <span className="tabular-nums">{formatMoney(cart.subtotal)}</span>}
          </Button>
        </div>
      )}

      <ItemSheet item={picked} onClose={() => setPicked(null)} onAdd={(l) => { cart.add(l); toast(`${l.item.name} added`); setPicked(null); }} />
      <CartSheet open={cartOpen} onClose={() => setCartOpen(false)} placed={placed} setPlaced={setPlaced} />
      <Assistant onOpenItem={setPicked} onOpenCart={() => setCartOpen(true)} onApplyFilters={(t) => { setTags(t); setQuery(""); }} />
    </div>
  );
}
