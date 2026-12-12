import { useEffect, useMemo, useState } from "react";
import { AppBackdrop, Assistant, Badge, Button, Chip, Icon, ThemeDrawer, Tabs, useToast } from "@dineflow/ui";
import { formatMoney, restaurant, type MenuItem, type OrderStatus } from "@dineflow/mocks";
import { api } from "./api";
import { useMenu } from "./data";
import { menuReply, quickStarts } from "./assistant/brain";
import type { Tag } from "./assistant/engine";
import { CartSheet, type Placed } from "./CartSheet";
import { ItemSheet } from "./ItemSheet";
import { FoodVisual } from "./FoodVisual";
import { MenuCard } from "./MenuCard";
import { useCart } from "./cart";

const TAGS: Tag[] = ["vegetarian", "halal", "spicy", "gluten-free"];
const ICONS: Record<string, string> = { Starters: "🥖", Mains: "🍔", Desserts: "🍰", Drinks: "🍋" };

export function App() {
  const toast = useToast();
  const cart = useCart();
  const { token, tableName, menu, categories } = useMenu();
  const [cat, setCat] = useState<string>(categories[0] ?? "");
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [picked, setPicked] = useState<MenuItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  // The placed order survives a page refresh, so the diner can keep tracking it.
  const [placed, setPlaced] = useState<Placed | null>(() => {
    try { return token ? JSON.parse(localStorage.getItem(`dineflow.order.${token}`) ?? "null") : null; } catch { return null; }
  });
  useEffect(() => {
    if (token && placed) localStorage.setItem(`dineflow.order.${token}`, JSON.stringify(placed));
  }, [token, placed]);

  const orderId = placed?.id, track = placed?.track, done = placed?.status === "Completed" || placed?.status === "Cancelled";
  useEffect(() => {
    if (!token || !orderId || !track || done) return;
    const timer = setInterval(() => {
      api<{ order: { status: OrderStatus } }>(`/t/${token}/orders/${orderId}`, { headers: { "X-Track-Token": track } })
        .then((r) => setPlaced((p) => (p && p.status !== r.order.status ? { ...p, status: r.order.status } : p)))
        .catch(() => {}); // a missed poll is retried on the next tick
    }, 5000);
    return () => clearInterval(timer);
  }, [token, orderId, track, done]);

  const visible = useMemo(() => menu.filter((m) =>
    (query ? true : m.category === cat) &&
    m.name.toLowerCase().includes(query.toLowerCase()) &&
    tags.every((t) => m.tags.includes(t))), [menu, cat, query, tags]);

  const featured = menu.find((m) => m.available && m.options?.length) ?? menu.find((m) => m.available);
  const usedTags = TAGS.filter((t) => menu.some((m) => m.tags.includes(t)));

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
              <p className="text-xs font-medium text-muted">{[restaurant.name, restaurant.branch].filter(Boolean).join(" · ")} · Table {tableName}</p>
              <h1 className="mt-0.5 text-xl leading-tight sm:text-2xl">What would you like <span className="text-primary">today?</span></h1>
            </div>
            <div className="flex items-center gap-2">
              {placed && <Badge tone="primary">{placed.number}</Badge>}
              <ThemeDrawer />
            </div>
          </div>
          <div className="relative">
            <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the menu" aria-label="Search the menu"
              className="df-glass-inner h-11 w-full rounded-full pl-10 pr-4 text-sm placeholder:text-muted focus:border-primary" />
          </div>
          <Tabs label="Menu categories" value={cat} onChange={(c) => { setCat(c); setQuery(""); }}
            items={categories.map((c) => ({ id: c, label: c, icon: ICONS[c] ?? "🍽️" }))} />
          <div className="no-scrollbar flex gap-2 overflow-x-auto" role="group" aria-label="Dietary filters">
            {usedTags.map((t) => (
              <Chip key={t} className="h-8 text-xs" pressed={tags.includes(t)} onClick={() => setTags((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>{t}</Chip>
            ))}
            {tags.length > 0 && <Button size="sm" variant="ghost" onClick={() => setTags([])}>Clear</Button>}
          </div>
        </div>
      </header>

      {!query && tags.length === 0 && featured && (
        <section aria-label="Chef's pick" className="px-4 pt-2">
          <div className="df-glass relative flex items-center gap-4 overflow-hidden rounded-lg p-4">
            <div className="min-w-0 flex-1">
              <Badge tone="accent">Chef's pick</Badge>
              <h2 className="mt-2 text-xl leading-tight">{featured.name}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{featured.description}</p>
              <div className="mt-3 flex items-center gap-3">
                <span className="font-semibold tabular-nums">{formatMoney(featured.price)}</span>
                <Button size="sm" onClick={() => (featured.options?.some((o) => o.required) ? setPicked(featured) : quickAdd(featured))}><Icon name="plus" size={16} />Add</Button>
              </div>
            </div>
            <FoodVisual item={featured} size="lg" className="size-28 shrink-0 sm:size-36" />
          </div>
        </section>
      )}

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
      <Assistant title="Plate assistant" note="Demo mode · you can always order from the menu"
        greeting={<>Hey there, <span className="text-primary">what are you craving?</span></>} quickStarts={quickStarts} placeholder="Try “spicy under 600”"
        storageKey="dineflow.customer.assistant"
        respond={(p) => menuReply(p, { menu, placed, onOpenItem: setPicked, onOpenCart: () => setCartOpen(true), onApplyFilters: (t) => { setTags(t); setQuery(""); } })} />
    </div>
  );
}
