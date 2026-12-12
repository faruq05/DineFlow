import { useMemo, useRef, useState } from "react";
import {
  AppearancePanel, Assistant, Badge, Button, Chip, DishArt, Field, Icon, Quantity, Sheet, Tabs, cx, tintClass, useToast,
  type AssistantBlock, type IconName, type Tint,
} from "@dineflow/ui";
import { categories, estimateTotals, formatMoney, menu, orderFlow, restaurant, type MenuItem, type OrderStatus } from "@dineflow/mocks";
import { replyTo, type Reply } from "./brain";

interface CartLine { key: string; item: MenuItem; qty: number; choices: Record<string, string[]>; note: string; unit: number }
type Order = { number: string; status: OrderStatus } | null;
type Tag = MenuItem["tags"][number];
const TAGS: Tag[] = ["vegetarian", "halal", "spicy", "gluten-free"];
const TINTS: Record<string, Tint> = { Starters: "success", Mains: "secondary", Desserts: "primary", Drinks: "accent" };
const tintOf = (m: MenuItem) => TINTS[m.category] ?? "primary";
const FEATURED = menu.find((m) => m.id === "i3") ?? menu[0]!;

function unitPrice(item: MenuItem, choices: Record<string, string[]>) {
  let p = item.price;
  for (const o of item.options ?? []) for (const c of o.choices) if (choices[o.id]?.includes(c.id)) p += c.price;
  return p;
}

export function App() {
  const toast = useToast();
  const [cat, setCat] = useState<string>(categories[0]);
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [picked, setPicked] = useState<MenuItem | null>(null);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [placed, setPlaced] = useState<Order>(null);
  const [looks, setLooks] = useState(false);
  const [chat, setChat] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const visible = useMemo(() => menu.filter((m) =>
    (query ? true : m.category === cat) &&
    m.name.toLowerCase().includes(query.toLowerCase()) &&
    tags.every((t) => m.tags.includes(t))), [cat, query, tags]);

  const count = cart.reduce((n, l) => n + l.qty, 0);
  const subtotal = cart.reduce((n, l) => n + l.qty * l.unit, 0);

  function add(line: Omit<CartLine, "key">) {
    const key = JSON.stringify([line.item.id, line.choices, line.note]);
    setCart((c) => c.some((l) => l.key === key)
      ? c.map((l) => (l.key === key ? { ...l, qty: l.qty + line.qty } : l))
      : [...c, { ...line, key }]);
    toast(`${line.item.name} added`);
  }

  /** Items with a required choice open the dish sheet; the rest go straight to the cart. */
  function quickAdd(m: MenuItem) {
    if (m.options?.some((o) => o.required)) setPicked(m);
    else add({ item: m, qty: 1, choices: {}, note: "", unit: m.price });
  }

  function respond(prompt: string): AssistantBlock[] {
    return toBlocks(replyTo(prompt, { menu, order: placed, cart: cart.map((l) => ({ name: l.item.name, qty: l.qty, unit: l.unit })) }));
  }

  function toBlocks(r: Reply): AssistantBlock[] {
    switch (r.kind) {
      case "picks":
        return [{ type: "items", title: r.title, items: r.items.map((m) => ({
          id: m.id, title: m.name, detail: m.description, meta: m.available ? formatMoney(m.price) : "Sold out",
          art: <DishArt glyph={m.emoji} size="sm" />,
          action: m.available ? { label: m.options?.some((o) => o.required) ? "Choose" : "Add", onSelect: () => quickAdd(m) } : undefined,
        })) }];
      case "cart":
        return [{ type: "summary", title: "Your cart", rows: r.rows, total: ["Estimated total", r.total], note: "The restaurant confirms the final total.",
          actions: [{ label: "Review and order", primary: true, onSelect: () => setCartOpen(true) }] }];
      case "order":
        return [{ type: "steps", title: `Order ${r.number}`, steps: r.steps, current: r.current }];
      case "budget":
        return [{ type: "form", title: "What's your budget per dish?", submit: "Show dishes", fields: [{ id: "max", label: "Amount in taka", placeholder: "400", numeric: true }],
          toPrompt: (v) => `Dishes under ${v.max} taka` }];
      case "waiter":
        return [{ type: "summary", title: "Call a waiter", rows: [["Table", "T4"]], note: "Demo only: nothing is sent to staff yet.",
          actions: [{ label: "Call waiter", primary: true, onSelect: () => [{ type: "text", text: "This is where the request would reach staff. For now, please wave to them." }] }] }];
      case "help":
        return [{ type: "options", title: r.lead, options: [
          { label: "Recommend something", prompt: "Recommend something" },
          { label: "Set a budget", prompt: "I have a budget" },
          { label: "Vegetarian", prompt: "Show vegetarian dishes" },
          { label: "Call a waiter", prompt: "Call a waiter" },
        ] }];
      case "text":
        return [{ type: "text", text: r.text }];
    }
  }

  const suggestions = [
    ...(placed ? ["Where's my order?"] : []),
    ...(count ? ["What's in my cart?"] : ["Recommend something"]),
    "Under 400 taka", "Vegetarian", `Show ${cat.toLowerCase()}`, "Call a waiter",
  ];

  return (
    <div className="mx-auto min-h-dvh max-w-5xl px-4 pb-32">
      <header className="flex items-center justify-between gap-3 pt-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">{restaurant.branch} · Table T4</p>
          <h1 className="text-2xl">{restaurant.name}</h1>
        </div>
        {placed && (
          <button onClick={() => setCartOpen(true)} className="cursor-pointer"><Badge tone="primary" className="df-pop px-3 py-1.5">Order {placed.number} · {placed.status}</Badge></button>
        )}
      </header>

      {!query && (
        <section aria-label="Chef's pick" className="df-orb mt-4 flex items-center justify-between gap-4 overflow-hidden rounded-lg p-5 text-primary-fg">
          <div>
            <p className="inline-block rounded-full bg-accent px-2.5 py-0.5 text-xs font-bold text-accent-fg">Chef's pick</p>
            <h2 className="mt-2 text-2xl leading-tight sm:text-3xl">{FEATURED.name}</h2>
            <p className="mt-1 max-w-sm text-sm opacity-85">{FEATURED.description}</p>
            <button onClick={() => setPicked(FEATURED)} className="mt-3 inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-bold text-fg shadow-card transition hover:-translate-y-px cursor-pointer">
              <Icon name="plus" size={16} /> Order · {formatMoney(FEATURED.price)}
            </button>
          </div>
          <DishArt glyph={FEATURED.emoji} size="md" className="df-float sm:size-44 sm:text-8xl" />
        </section>
      )}

      <div className="sticky top-0 z-20 -mx-4 px-4 py-3">
        <div className="df-glass grid gap-2 rounded-lg p-2">
          <label className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-muted focus-within:border-primary">
            <Icon name="search" size={16} />
            <input ref={searchRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search the menu" aria-label="Search the menu"
              className="min-w-0 flex-1 bg-transparent text-sm text-fg placeholder:text-muted focus-visible:outline-none" />
          </label>
          <Tabs label="Menu categories" value={cat} onChange={(c) => { setCat(c); setQuery(""); }} items={categories.map((c) => ({ id: c, label: c }))} />
          <div className="flex gap-2 overflow-x-auto py-0.5 no-scrollbar" role="group" aria-label="Dietary filters">
            {TAGS.map((t) => (
              <Chip key={t} className="shrink-0 capitalize" pressed={tags.includes(t)} onClick={() => setTags((s) => s.includes(t) ? s.filter((x) => x !== t) : [...s, t])}>{t}</Chip>
            ))}
          </div>
        </div>
      </div>

      <main id={`panel-${cat}`} role="tabpanel" aria-labelledby={`tab-${cat}`} className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-3 lg:grid-cols-4">
        {visible.length === 0 && <p className="col-span-full py-12 text-center text-sm text-muted">Nothing matches. Try clearing a filter.</p>}
        {visible.map((m) => (
          <article key={m.id} className={cx("df-rise relative flex flex-col rounded-lg border border-line p-3 transition", tintClass[tintOf(m)], m.available ? "hover:-translate-y-1 hover:shadow-pop" : "opacity-60")}>
            <button disabled={!m.available} onClick={() => setPicked(m)} aria-label={`${m.name}, ${formatMoney(m.price)}${m.available ? "" : ", sold out"}`}
              className="grid flex-1 content-start gap-2 text-left cursor-pointer disabled:cursor-not-allowed">
              <DishArt glyph={m.emoji} className="mx-auto my-2" />
              <span className="font-display text-base font-bold leading-tight">{m.name}</span>
              <span className="line-clamp-2 text-xs text-muted">{m.description}</span>
              <span className="flex flex-wrap gap-1">
                {!m.available && <Badge tone="danger">Sold out</Badge>}
                {m.tags.includes("spicy") && <Badge tone="warning">Spicy</Badge>}
                {m.tags.includes("vegetarian") && <Badge tone="success">Veg</Badge>}
              </span>
            </button>
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-base font-bold">{formatMoney(m.price)}</span>
              {m.available && (
                <button onClick={() => quickAdd(m)} aria-label={`Add ${m.name}`} className="grid size-9 place-items-center rounded-full bg-primary text-primary-fg shadow-card transition hover:scale-110 active:scale-95 cursor-pointer">
                  <Icon name="plus" size={18} />
                </button>
              )}
            </div>
          </article>
        ))}
      </main>

      <nav aria-label="Actions" className="df-glass fixed bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full p-1.5">
        <DockButton icon="home" label="Menu" onClick={() => { setQuery(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
        <DockButton icon="search" label="Search" onClick={() => searchRef.current?.focus()} />
        <DockButton icon="spark" label="Assistant" active={chat} onClick={() => setChat((v) => !v)} />
        <DockButton icon="palette" label="Appearance" active={looks} onClick={() => setLooks((v) => !v)} />
        <button onClick={() => setCartOpen(true)} className="flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-4 text-sm font-bold text-primary-fg cursor-pointer">
          <Icon name="bag" size={18} />
          {count > 0 ? <span key={count} className="df-pop">{count} · {formatMoney(subtotal)}</span> : <span>{placed ? "Track" : "Cart"}</span>}
        </button>
      </nav>

      <ItemSheet item={picked} onClose={() => setPicked(null)} onAdd={(l) => { add(l); setPicked(null); }} />
      <CartSheet open={cartOpen} onClose={() => setCartOpen(false)} cart={cart} setCart={setCart} placed={placed} setPlaced={setPlaced} />
      <AppearancePanel open={looks} onClose={() => setLooks(false)} />
      <Assistant title="Table assistant" note="Demo · sample replies" greeting="What are you in the mood for?" storageKey="dineflow.customer.assistant"
        suggestions={suggestions} respond={respond} open={chat} onOpenChange={setChat} />
    </div>
  );
}

function DockButton({ icon, label, onClick, active }: { icon: IconName; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} aria-label={label} aria-pressed={active} title={label}
      className={cx("grid size-11 place-items-center rounded-full transition cursor-pointer", active ? "bg-primary/15 text-primary" : "text-muted hover:bg-line/60 hover:text-fg")}>
      <Icon name={icon} />
    </button>
  );
}

function ItemSheet({ item, onClose, onAdd }: { item: MenuItem | null; onClose: () => void; onAdd: (l: Omit<CartLine, "key">) => void }) {
  const [qty, setQty] = useState(1);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [showErr, setShowErr] = useState(false);

  // Reset when the sheet opens for an item.
  const [seen, setSeen] = useState<string | null>(null);
  if ((item?.id ?? null) !== seen) { setSeen(item?.id ?? null); setQty(1); setChoices({}); setNote(""); setShowErr(false); }

  if (!item) return <Sheet open={false} onClose={onClose} title="Item">{null}</Sheet>;
  const missing = (item.options ?? []).filter((o) => o.required && !choices[o.id]?.length);
  const unit = unitPrice(item, choices);

  function toggle(oid: string, cid: string, single: boolean) {
    setChoices((s) => {
      const cur = s[oid] ?? [];
      const next = single ? [cid] : cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid];
      return { ...s, [oid]: next };
    });
  }

  return (
    <Sheet open onClose={onClose} title={item.name}
      footer={
        <div className="flex items-center justify-between gap-4">
          <Quantity label={item.name} value={qty} min={1} onChange={setQty} />
          <Button size="lg" className="flex-1" onClick={() => missing.length ? setShowErr(true) : onAdd({ item, qty, choices, note, unit })}>
            Add · {formatMoney(unit * qty)}
          </Button>
        </div>
      }>
      <div className="grid gap-4">
        <div className={cx("grid place-items-center rounded-lg py-5", tintClass[tintOf(item)])}>
          <DishArt glyph={item.emoji} size="lg" />
        </div>
        <p className="text-sm text-muted">{item.description}</p>
        {(item.options ?? []).map((o) => (
          <fieldset key={o.id} className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold">{o.label} {o.required ? <Badge tone="primary">Required</Badge> : <span className="text-xs font-normal text-muted">Optional</span>}</legend>
            <div className="flex flex-wrap gap-2">
              {o.choices.map((c) => (
                <Chip key={c.id} pressed={!!choices[o.id]?.includes(c.id)} onClick={() => toggle(o.id, c.id, o.required)}>
                  {c.label}{c.price ? ` +${formatMoney(c.price)}` : ""}
                </Chip>
              ))}
            </div>
            {showErr && missing.some((m) => m.id === o.id) && <p role="alert" className="text-xs text-danger">Please choose one: {o.label}</p>}
          </fieldset>
        ))}
        <Field label="Notes for the kitchen" placeholder="e.g. no onions" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}

function CartSheet({ open, onClose, cart, setCart, placed, setPlaced }: {
  open: boolean; onClose: () => void; cart: CartLine[]; setCart: (f: (c: CartLine[]) => CartLine[]) => void;
  placed: Order; setPlaced: (p: Order) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ name?: string; phone?: string }>({});
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const subtotal = cart.reduce((n, l) => n + l.qty * l.unit, 0);
  const t = estimateTotals(subtotal);

  function place() {
    const e: typeof err = {};
    if (!name.trim()) e.name = "Please enter your name";
    if (!/^(\+?88)?01[3-9]\d{8}$/.test(phone.replace(/\s|-/g, ""))) e.phone = "Enter a valid Bangladesh mobile number";
    setErr(e);
    if (Object.keys(e).length) return;
    setBusy(true); // button locks to prevent double submit
    setTimeout(() => {
      const number = `#${1043 + Math.floor(Math.random() * 50)}`;
      setPlaced({ number, status: "New" });
      setCart(() => []);
      setBusy(false);
      advance(number);
    }, 700);
  }

  // Mock live tracking: steps through the order flow. Real build uses polling /api/v1.
  function advance(number: string) {
    clearInterval(timer.current); // only the newest order is tracked
    let i = 0;
    timer.current = setInterval(() => {
      i += 1;
      const next = orderFlow[i];
      if (!next || next === "Completed") return clearInterval(timer.current);
      setPlaced({ number, status: next });
    }, 4000);
  }

  return (
    <Sheet open={open} onClose={onClose} title={placed && cart.length === 0 ? "Your order" : "Your cart"}
      footer={cart.length > 0 && (
        <div className="grid gap-3">
          <dl className="grid gap-1 text-sm">
            <Row k="Subtotal" v={formatMoney(t.subtotal)} />
            <Row k="Service charge" v={formatMoney(t.service)} />
            <Row k="Tax" v={formatMoney(t.tax)} />
            <Row k="Estimated total" v={formatMoney(t.total)} strong />
          </dl>
          <p className="text-xs text-muted">Pay at the restaurant. The final total is confirmed by the restaurant.</p>
          <Button size="lg" loading={busy} onClick={place}>Place order</Button>
        </div>
      )}>
      {cart.length === 0 && !placed && <p className="py-10 text-center text-sm text-muted">Your cart is empty.</p>}
      {placed && cart.length === 0 && <Tracker placed={placed} />}
      {cart.length > 0 && (
        <div className="grid gap-4">
          <ul className="grid gap-2">
            {cart.map((l) => (
              <li key={l.key} className="flex items-center gap-3 rounded-md border border-line p-2">
                <DishArt glyph={l.item.emoji} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{l.item.name}</p>
                  {l.note && <p className="truncate text-xs text-muted">“{l.note}”</p>}
                  <p className="text-xs font-semibold text-primary">{formatMoney(l.unit * l.qty)}</p>
                </div>
                <Quantity label={l.item.name} value={l.qty}
                  onChange={(n) => setCart((c) => n === 0 ? c.filter((x) => x.key !== l.key) : c.map((x) => x.key === l.key ? { ...x, qty: n } : x))} />
              </li>
            ))}
          </ul>
          <div className="grid gap-3 border-t border-line pt-4">
            <Field label="Your name" value={name} onChange={(e) => setName(e.target.value)} error={err.name} autoComplete="name" />
            <Field label="Mobile number" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={err.phone} autoComplete="tel"
              hint="Mock OTP check comes next. NEEDS CREDENTIALS for real SMS." />
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return <div className={`flex justify-between ${strong ? "text-base font-bold" : "text-muted"}`}><dt>{k}</dt><dd>{v}</dd></div>;
}

function Tracker({ placed }: { placed: NonNullable<Order> }) {
  const idx = orderFlow.indexOf(placed.status);
  return (
    <div>
      <p className="mb-4 text-sm text-muted">Order {placed.number} · updates live</p>
      <ol className="grid gap-0" aria-label="Order progress">
        {orderFlow.slice(0, 5).map((s, i) => {
          const done = i < idx, current = i === idx;
          return (
            <li key={s} aria-current={current ? "step" : undefined} className="flex items-center gap-3 py-2">
              <span className={cx("grid size-7 place-items-center rounded-full text-xs font-bold transition", done ? "bg-success text-surface" : current ? "bg-primary text-primary-fg ring-4 ring-primary/20" : "bg-line text-muted")}>{done ? <Icon name="check" size={14} /> : i + 1}</span>
              <span className={current ? "font-bold" : done ? "" : "text-muted"}>{s}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
