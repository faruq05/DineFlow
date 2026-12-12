import { useMemo, useState } from "react";
import { Badge, Button, Card, Chip, Field, Quantity, Sheet, Tabs, useToast } from "@dineflow/ui";
import { categories, estimateTotals, formatMoney, menu, orderFlow, restaurant, type MenuItem, type OrderStatus } from "@dineflow/mocks";
import { ThemeSwitcher } from "./ThemeSwitcher";

interface CartLine { key: string; item: MenuItem; qty: number; choices: Record<string, string[]>; note: string; unit: number }
type Tag = MenuItem["tags"][number];
const TAGS: Tag[] = ["vegetarian", "halal", "spicy", "gluten-free"];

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
  const [placed, setPlaced] = useState<{ number: string; status: OrderStatus } | null>(null);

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

  return (
    <div className="mx-auto min-h-dvh max-w-2xl pb-28">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 px-4 pb-3 pt-4 backdrop-blur">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl">{restaurant.name}</h1>
            <p className="text-xs text-muted">{restaurant.branch} · Table T4</p>
          </div>
          {placed && <Badge tone="primary">Order {placed.number}</Badge>}
        </div>
        <input
          type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search the menu" aria-label="Search the menu"
          className="mt-3 h-10 w-full rounded-full border border-line bg-surface px-4 text-sm placeholder:text-muted focus:border-primary"
        />
        <Tabs className="mt-3" label="Menu categories" value={cat} onChange={(c) => { setCat(c); setQuery(""); }}
          items={categories.map((c) => ({ id: c, label: c }))} />
        <div className="mt-2 flex gap-2 overflow-x-auto" role="group" aria-label="Dietary filters">
          {TAGS.map((t) => (
            <Chip key={t} pressed={tags.includes(t)} onClick={() => setTags((s) => s.includes(t) ? s.filter((x) => x !== t) : [...s, t])}>{t}</Chip>
          ))}
        </div>
      </header>

      <main id={`panel-${cat}`} role="tabpanel" aria-labelledby={`tab-${cat}`} className="grid gap-3 p-4">
        {visible.length === 0 && <p className="py-12 text-center text-sm text-muted">Nothing matches. Try clearing a filter.</p>}
        {visible.map((m) => (
          <Card key={m.id} interactive={m.available} className="flex items-center gap-4 p-3">
            <button
              disabled={!m.available} onClick={() => setPicked(m)}
              className="flex flex-1 items-center gap-4 text-left disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              aria-label={`${m.name}, ${formatMoney(m.price)}${m.available ? "" : ", sold out"}`}
            >
              <span className="grid size-16 shrink-0 place-items-center rounded-md bg-primary/10 text-3xl" aria-hidden>{m.emoji}</span>
              <span className="flex-1">
                <span className="block font-medium">{m.name}</span>
                <span className="block text-sm text-muted line-clamp-1">{m.description}</span>
                <span className="mt-1 flex items-center gap-2">
                  <span className="text-sm font-semibold">{formatMoney(m.price)}</span>
                  {!m.available && <Badge tone="danger">Sold out</Badge>}
                  {m.tags.includes("spicy") && <Badge tone="warning">Spicy</Badge>}
                  {m.tags.includes("vegetarian") && <Badge tone="success">Veg</Badge>}
                </span>
              </span>
            </button>
          </Card>
        ))}
      </main>

      {(count > 0 || placed) && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl p-4 df-sheet-in">
          <Button size="lg" block onClick={() => setCartOpen(true)} className="shadow-pop justify-between">
            <span>{placed && count === 0 ? "Track your order" : `View cart · ${count}`}</span>
            {count > 0 && <span>{formatMoney(subtotal)}</span>}
          </Button>
        </div>
      )}

      <ItemSheet item={picked} onClose={() => setPicked(null)} onAdd={(l) => { add(l); setPicked(null); }} />
      <CartSheet open={cartOpen} onClose={() => setCartOpen(false)} cart={cart} setCart={setCart} placed={placed} setPlaced={setPlaced} />
      <ThemeSwitcher />
    </div>
  );
}

function ItemSheet({ item, onClose, onAdd }: { item: MenuItem | null; onClose: () => void; onAdd: (l: Omit<CartLine, "key">) => void }) {
  const [qty, setQty] = useState(1);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [showErr, setShowErr] = useState(false);

  // Reset when a different item opens.
  const [seen, setSeen] = useState<string | null>(null);
  if (item && item.id !== seen) { setSeen(item.id); setQty(1); setChoices({}); setNote(""); setShowErr(false); }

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
          <Button className="flex-1" onClick={() => missing.length ? setShowErr(true) : onAdd({ item, qty, choices, note, unit })}>
            Add · {formatMoney(unit * qty)}
          </Button>
        </div>
      }>
      <div className="grid gap-4">
        <div className="grid h-32 place-items-center rounded-md bg-primary/10 text-6xl" aria-hidden>{item.emoji}</div>
        <p className="text-sm text-muted">{item.description}</p>
        {(item.options ?? []).map((o) => (
          <fieldset key={o.id} className="grid gap-2">
            <legend className="text-sm font-medium">{o.label} {o.required ? <Badge tone="primary">Required</Badge> : <span className="text-xs text-muted">Optional</span>}</legend>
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
  placed: { number: string; status: OrderStatus } | null; setPlaced: (p: { number: string; status: OrderStatus } | null) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ name?: string; phone?: string }>({});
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
    let i = 0;
    const timer = setInterval(() => {
      i += 1;
      const next = orderFlow[i];
      if (!next || next === "Completed") return clearInterval(timer);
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
          <ul className="grid gap-3">
            {cart.map((l) => (
              <li key={l.key} className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{l.item.name}</p>
                  {l.note && <p className="text-xs text-muted">“{l.note}”</p>}
                  <p className="text-xs text-muted">{formatMoney(l.unit * l.qty)}</p>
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
  return <div className={`flex justify-between ${strong ? "text-base font-semibold" : "text-muted"}`}><dt>{k}</dt><dd>{v}</dd></div>;
}

function Tracker({ placed }: { placed: { number: string; status: OrderStatus } }) {
  const idx = orderFlow.indexOf(placed.status);
  return (
    <div>
      <p className="mb-4 text-sm text-muted">Order {placed.number} · updates live</p>
      <ol className="grid gap-0" aria-label="Order progress">
        {orderFlow.slice(0, 5).map((s, i) => {
          const done = i < idx, current = i === idx;
          return (
            <li key={s} aria-current={current ? "step" : undefined} className="flex items-center gap-3 py-2">
              <span className={`grid size-6 place-items-center rounded-full text-xs transition ${done ? "bg-success text-white" : current ? "bg-primary text-primary-fg ring-4 ring-primary/20" : "bg-line text-muted"}`}>{done ? "✓" : i + 1}</span>
              <span className={current ? "font-semibold" : done ? "" : "text-muted"}>{s}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
