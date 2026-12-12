import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Badge, Button, Chip, Quantity, cx, useToast } from "@dineflow/ui";
import { estimateTotals, formatMoney, menu, type MenuItem } from "@dineflow/mocks";
import { FoodVisual } from "../FoodVisual";
import { useCart } from "../cart";
import { respond, summarize, type Block, type Parsed, type Tag, type Turn } from "./engine";
import { clampPos, useDrag, type Pos } from "./useDrag";

const ORB = 60;
const KEY = "dineflow.assistant.pos";
const QUICK = [
  { icon: "🥗", label: "Vegetarian picks", q: "vegetarian" },
  { icon: "🌶", label: "Something spicy", q: "spicy" },
  { icon: "💸", label: "Under ৳500", q: "anything under 500" },
  { icon: "🍋", label: "Cold drinks", q: "drinks" },
  { icon: "🛒", label: "Show my cart", q: "my cart" },
  { icon: "🛎", label: "Call a waiter", q: "call a waiter" },
];

interface Props {
  onOpenItem: (item: MenuItem) => void;
  onOpenCart: () => void;
  onApplyFilters: (tags: Tag[]) => void;
}

function panelSize() {
  return { w: Math.min(384, window.innerWidth - 16), h: Math.min(600, window.innerHeight - 16) };
}

/**
 * Draggable glassmorphism assistant. The orb and the open panel can both be moved
 * (pointer drag, or arrow keys on the grip). Replies are structured cards, not plain text.
 * MOCK: answers come from a local keyword engine; swap for the `AIProvider` later.
 * Ordering never depends on it (CLAUDE.md rule 20).
 */
export function Assistant(props: Props) {
  const [open, setOpen] = useState(false);
  const [orb, setOrb] = useState<Pos | null>(null);
  const [panel, setPanel] = useState<Pos | null>(null);

  // Initial orb position: bottom-right, above the cart bar. Restored from localStorage if saved.
  useLayoutEffect(() => {
    let p: Pos | null = null;
    try { p = JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { /* ignore */ }
    setOrb(clampPos(p ?? { x: window.innerWidth - ORB - 16, y: window.innerHeight - ORB - 96 }, { w: ORB, h: ORB }));
  }, []);
  useEffect(() => {
    const onResize = () => { setOrb((o) => o && clampPos(o, { w: ORB, h: ORB })); setPanel((p) => p && clampPos(p, panelSize())); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => { if (orb) try { localStorage.setItem(KEY, JSON.stringify(orb)); } catch { /* ignore */ } }, [orb]);

  const orbDrag = useDrag({
    get: useCallback(() => orb ?? { x: 0, y: 0 }, [orb]),
    set: useCallback((p: Pos) => { setOrb(p); setPanel(null); }, []),
    size: useCallback(() => ({ w: ORB, h: ORB }), []),
    onTap: useCallback(() => setOpen(true), []),
  });

  if (!orb) return null;
  // Open panel sits where the orb was (bottom-right aligned) unless the user moved it.
  const size = panelSize();
  const pp = panel ?? clampPos({ x: orb.x + ORB - size.w, y: orb.y + ORB - size.h }, size);

  if (!open) {
    return (
      <button
        type="button" aria-label="Open menu assistant. Drag to move." {...orbDrag}
        style={{ transform: `translate(${orb.x}px, ${orb.y}px)`, touchAction: "none" }}
        className="df-glass fixed left-0 top-0 z-40 grid size-[60px] cursor-grab place-items-center rounded-full text-2xl transition-shadow active:cursor-grabbing hover:shadow-pop"
      >
        <span aria-hidden className="absolute inset-1 rounded-full opacity-90" style={{ background: "radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--df-primary) 55%, white), var(--df-primary) 60%, var(--df-secondary))", animation: "df-pulse 2.4s ease-out infinite" }} />
        <span aria-hidden className="relative text-primary-fg df-float">✦</span>
      </button>
    );
  }
  return <Panel {...props} pos={pp} setPos={setPanel} size={size} onClose={() => { setOrb(clampPos({ x: pp.x + size.w - ORB, y: pp.y + size.h - ORB }, { w: ORB, h: ORB })); setPanel(null); setOpen(false); }} />;
}

function Panel({ pos, setPos, size, onClose, onOpenItem, onOpenCart, onApplyFilters }: Props & { pos: Pos; setPos: (p: Pos) => void; size: { w: number; h: number }; onClose: () => void }) {
  const cart = useCart();
  const toast = useToast();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => { inputRef.current?.focus(); const t = timers.current; return () => t.forEach(clearTimeout); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns, typing]);

  function ask(text: string) {
    const q = text.trim();
    if (!q || typing) return;
    const { parsed, blocks } = respond(q, menu);
    setTurns((t) => [...t, { id: seq.current++, role: "user", text: q, parsed }]);
    setDraft("");
    setTyping(true);
    timers.current.push(setTimeout(() => {
      setTurns((t) => [...t, { id: seq.current++, role: "assistant", blocks }]);
      setTyping(false);
    }, 650));
  }

  const drag = useDrag({ get: () => pos, set: setPos, size: () => size });
  function onGripKey(e: KeyboardEvent) {
    const step = e.shiftKey ? 64 : 20;
    const d: Record<string, Pos> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
    const v = d[e.key];
    if (!v) return;
    e.preventDefault();
    setPos(clampPos({ x: pos.x + v.x, y: pos.y + v.y }, size));
  }

  function act(id: "call-waiter" | "request-bill") {
    // Mock: no real notification is sent. The real flow raises a staff alert on the dashboard.
    toast(id === "call-waiter" ? "Waiter notified (demo)" : "Bill requested (demo)");
  }

  return (
    <section
      role="dialog" aria-label="Menu assistant" aria-modal="false"
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
      style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, width: size.w, height: size.h }}
      className="df-glass df-pop fixed left-0 top-0 z-40 flex flex-col overflow-hidden rounded-[calc(var(--df-radius-lg)+6px)]"
    >
      <span aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: "radial-gradient(120% 60% at 0% 0%, color-mix(in srgb, var(--df-primary) 22%, transparent), transparent 60%), radial-gradient(90% 50% at 100% 100%, color-mix(in srgb, var(--df-secondary) 22%, transparent), transparent 60%)" }} />

      <header {...drag} style={{ touchAction: "none" }} className="relative flex cursor-grab items-center gap-3 border-b border-[var(--df-glass-line)] px-4 py-3 active:cursor-grabbing">
        <span aria-hidden className="grid size-10 place-items-center rounded-full text-primary-fg" style={{ background: "radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--df-primary) 55%, white), var(--df-primary) 60%, var(--df-secondary))" }}>✦</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight">Plate assistant</h2>
          <p className="truncate text-xs text-muted">Demo mode · you can always order from the menu</p>
        </div>
        <button type="button" onPointerDown={(e) => e.stopPropagation()} onKeyDown={onGripKey} aria-label="Move assistant. Use arrow keys, hold Shift for bigger steps."
          className="grid size-8 place-items-center rounded-full text-muted hover:bg-fg/8 hover:text-fg cursor-grab">⠿</button>
        <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onClose} aria-label="Minimize assistant"
          className="grid size-8 place-items-center rounded-full text-muted hover:bg-fg/8 hover:text-fg cursor-pointer">✕</button>
      </header>

      <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite" aria-relevant="additions">
        {turns.length === 0 && (
          <div className="df-fade-in">
            <h3 className="text-2xl leading-tight">Hey there, <span className="text-primary">what are you craving?</span></h3>
            <p className="mt-1 text-sm text-muted">Pick a quick start or type your own request.</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {QUICK.map((q) => (
                <button key={q.q} type="button" onClick={() => ask(q.q)}
                  className="df-glass-inner group flex flex-col items-start gap-2 rounded-lg p-3 text-left text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:shadow-card active:scale-[.97] cursor-pointer">
                  <span aria-hidden className="grid size-9 place-items-center rounded-full bg-primary/15 text-lg transition group-hover:scale-110">{q.icon}</span>
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <ol className="grid gap-4">
          {turns.map((t) => (
            <li key={t.id} className={cx("df-pop", t.role === "user" ? "justify-self-end" : "")}>
              {t.role === "user" ? <RequestCard text={t.text!} parsed={t.parsed!} /> : (
                <div className="grid gap-2.5">
                  {t.blocks!.map((b, i) => (
                    <BlockView key={i} block={b} onOpenItem={onOpenItem} onOpenCart={onOpenCart} onApplyFilters={onApplyFilters} onAct={act} />
                  ))}
                </div>
              )}
            </li>
          ))}
          {typing && (
            <li className="df-fade-in" aria-label="Assistant is typing">
              <span className="df-glass-inner inline-flex items-center gap-1.5 rounded-full px-4 py-3" aria-hidden>
                {[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-primary" style={{ animation: `df-dot 1s ${i * 0.15}s infinite` }} />)}
              </span>
            </li>
          )}
        </ol>
        <div ref={endRef} />
      </div>

      <footer className="relative border-t border-[var(--df-glass-line)] p-3">
        {turns.length > 0 && (
          <div className="no-scrollbar mb-2 flex gap-2 overflow-x-auto" role="group" aria-label="Quick requests">
            {QUICK.slice(0, 4).map((q) => <Chip key={q.q} pressed={false} onClick={() => ask(q.q)} className="h-8 text-xs"><span aria-hidden>{q.icon}</span>{q.label}</Chip>)}
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); ask(draft); }} className="flex items-center gap-2">
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Ask the assistant" placeholder="Try “spicy under 600”"
            className="df-glass-inner h-11 min-w-0 flex-1 rounded-full px-4 text-sm placeholder:text-muted focus:border-primary" />
          <Button type="submit" size="icon" aria-label="Send" disabled={!draft.trim() || typing}>➤</Button>
        </form>
      </footer>
    </section>
  );
}

/** The user's request, shown as a structured card with the understood criteria as chips. */
function RequestCard({ text, parsed }: { text: string; parsed: Parsed }) {
  const chips = summarize(parsed);
  return (
    <div className="max-w-[85%] rounded-lg rounded-br-sm bg-primary px-4 py-3 text-primary-fg shadow-[0_10px_22px_-12px_var(--df-primary)]">
      <p className="text-sm">{text}</p>
      {chips.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-1.5" aria-label="Understood as">
          {chips.map((c) => <span key={c} className="rounded-full bg-black/20 px-2 py-0.5 text-xs">{c}</span>)}
        </p>
      )}
    </div>
  );
}

function BlockView({ block, onOpenItem, onOpenCart, onApplyFilters, onAct }: { block: Block } & Pick<Props, "onOpenItem" | "onOpenCart" | "onApplyFilters"> & { onAct: (id: "call-waiter" | "request-bill") => void }) {
  switch (block.kind) {
    case "text":
      return <p className="df-glass-inner max-w-[92%] rounded-lg rounded-bl-sm px-4 py-3 text-sm">{block.text}</p>;
    case "items":
      return <ItemsCard title={block.title} ids={block.itemIds} onOpenItem={onOpenItem} />;
    case "filters":
      return <FiltersCard tags={block.tags} onApply={onApplyFilters} />;
    case "cart":
      return <CartCard onOpenCart={onOpenCart} />;
    case "actions":
      return (
        <div className="df-glass-inner grid gap-2 rounded-lg p-3">
          {block.actions.map((a) => <Button key={a.id} variant="soft" block onClick={() => onAct(a.id)}><span aria-hidden>{a.icon}</span>{a.label}</Button>)}
          <p className="text-xs text-muted">Demo only. No staff is actually notified yet.</p>
        </div>
      );
  }
}

function ItemsCard({ title, ids, onOpenItem }: { title: string; ids: string[]; onOpenItem: (i: MenuItem) => void }) {
  const { add } = useCart();
  const toast = useToast();
  const [added, setAdded] = useState<Set<string>>(new Set());
  const items = ids.map((id) => menu.find((m) => m.id === id)).filter((m): m is MenuItem => !!m);
  return (
    <div className="grid gap-2">
      <p className="px-1 text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <ul className="no-scrollbar -mx-4 flex scroll-px-4 snap-x gap-3 overflow-x-auto px-4 pb-1">
        {items.map((it) => {
          const needsChoice = it.options?.some((o) => o.required);
          return (
            <li key={it.id} className="df-glass-inner w-40 shrink-0 snap-start rounded-lg p-2">
              <FoodVisual item={it} size="sm" className="h-20 w-full" />
              <p className="mt-2 line-clamp-1 text-sm font-medium">{it.name}</p>
              <p className="text-xs text-muted tabular-nums">{formatMoney(it.price)}</p>
              <div className="mt-2 flex gap-1.5">
                <Button size="sm" className="flex-1 px-2" variant={added.has(it.id) ? "soft" : "primary"} aria-label={needsChoice ? `Choose options for ${it.name}` : `Add ${it.name} to cart`}
                  onClick={() => {
                    if (needsChoice) return onOpenItem(it);
                    add({ item: it, qty: 1, choices: {}, note: "", unit: it.price });
                    setAdded((s) => new Set(s).add(it.id));
                    toast(`${it.name} added`);
                  }}>{added.has(it.id) ? "Added ✓" : needsChoice ? "Options" : "Add"}</Button>
                <Button size="sm" variant="ghost" className="px-2" onClick={() => onOpenItem(it)} aria-label={`Details for ${it.name}`}>ⓘ</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FiltersCard({ tags, onApply }: { tags: Tag[]; onApply: (t: Tag[]) => void }) {
  const [sel, setSel] = useState<Tag[]>([]);
  const toast = useToast();
  return (
    <div className="df-glass-inner grid gap-3 rounded-lg p-3">
      <p className="text-sm font-medium">Dietary filters</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Dietary filters">
        {tags.map((t) => <Chip key={t} pressed={sel.includes(t)} onClick={() => setSel((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]))}>{t}</Chip>)}
      </div>
      <Button size="sm" variant="soft" onClick={() => { onApply(sel); toast(sel.length ? "Menu filtered" : "Filters cleared"); }}>Apply to menu</Button>
    </div>
  );
}

function CartCard({ onOpenCart }: { onOpenCart: () => void }) {
  const { lines, setQty, subtotal } = useCart();
  if (lines.length === 0) return <p className="df-glass-inner rounded-lg px-4 py-3 text-sm">Your cart is empty. Ask me for ideas!</p>;
  const t = estimateTotals(subtotal);
  return (
    <div className="df-glass-inner grid gap-3 rounded-lg p-3">
      <p className="text-sm font-medium">Your cart</p>
      <ul className="grid gap-2">
        {lines.map((l) => (
          <li key={l.key} className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-sm"><span aria-hidden>{l.item.emoji} </span>{l.item.name}</span>
            <Quantity label={l.item.name} value={l.qty} onChange={(n) => setQty(l.key, n)} />
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between border-t border-[var(--df-glass-line)] pt-2 text-sm">
        <span className="text-muted">Estimated total</span><Badge tone="primary" className="text-sm tabular-nums">{formatMoney(t.total)}</Badge>
      </div>
      <Button size="sm" onClick={onOpenCart}>Review and order</Button>
    </div>
  );
}
