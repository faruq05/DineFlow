import { tr } from "@dineflow/i18n";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import type { AssistantAction, AssistantBlock, AssistantHistory, AssistantQuickStart, AssistantReply, AssistantRespond } from "./assistantTypes";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { cx } from "./cx";
import { Icon } from "./Icon";
import { clampPos, useDrag, type Pos } from "./useDrag";
import { useDragScroll } from "./useDragScroll";

interface Turn { id: number; ask: string; understood?: string[]; blocks: AssistantBlock[] | null; partial?: string }

const ORB = 60;
// On a phone the menu stays visible above the dialog.
const panelSize = () => ({
  w: Math.min(384, window.innerWidth - 16),
  h: Math.min(600, window.innerHeight - 16, window.innerWidth < 640 ? Math.round(window.innerHeight * 0.72) : Infinity),
});
const orbGradient = "radial-gradient(circle at 30% 25%, color-mix(in srgb, var(--df-primary) 55%, white), var(--df-primary) 60%, var(--df-secondary))";

/**
 * Draggable glassmorphism assistant. The orb and the open panel can both be moved
 * (pointer drag, or arrow keys on the grip); Esc minimizes. Each request becomes its own
 * panel of structured results (cards, forms, steps) rather than plain text.
 * The "brain" is injected via `respond`, so a mock and a real AI provider are interchangeable.
 */
export function Assistant({ title, note, greeting, intro, quickStarts, respond, loadHistory, placeholder = tr("Ask anything"), storageKey = "dineflow.assistant", request }: {
  title: string; note: string; greeting: ReactNode; quickStarts: AssistantQuickStart[]; respond: AssistantRespond; placeholder?: string; storageKey?: string;
  /** Earlier turns to show when the panel opens, so a conversation survives closing it. */
  loadHistory?: AssistantHistory;
  /** A new id opens the panel; a non-empty text is asked straight away. A quiet one leaves the keyboard closed. */
  request?: { id: number; text: string; quiet?: boolean } | null;
  /** How the assistant introduces itself before the first message. */
  intro?: string;
}) {
  const [open, setOpen] = useState(false);
  // Once opened the panel stays mounted, so minimising keeps the chat, the draft and a reply in progress.
  const [opened, setOpened] = useState(false);
  useEffect(() => { if (open) setOpened(true); }, [open]);
  const [orb, setOrb] = useState<Pos | null>(null);
  const [panel, setPanel] = useState<Pos | null>(null);

  // The orb's place is kept as its distance from the bottom-right corner, so it stays in that
  // corner when the screen changes size. It starts just above the bottom bar.
  const corner = useRef({ right: 16, bottom: 96 });
  const fromCorner = () => clampPos({ x: window.innerWidth - ORB - corner.current.right, y: window.innerHeight - ORB - corner.current.bottom }, { w: ORB, h: ORB });
  useLayoutEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
      if (typeof saved?.right === "number" && typeof saved?.bottom === "number") corner.current = saved;
    } catch { /* ignore */ }
    setOrb(fromCorner());
  }, [storageKey]);
  useEffect(() => {
    const onResize = () => { setOrb((o) => o && fromCorner()); setPanel((p) => p && clampPos(p, panelSize())); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const move = (p: Pos) => {
    corner.current = { right: window.innerWidth - ORB - p.x, bottom: window.innerHeight - ORB - p.y };
    setOrb(p);
    try { localStorage.setItem(storageKey, JSON.stringify(corner.current)); } catch { /* ignore */ }
  };

  const orbDrag = useDrag({
    get: useCallback(() => orb ?? { x: 0, y: 0 }, [orb]),
    set: useCallback((p: Pos) => { move(p); setPanel(null); }, [storageKey]),
    size: useCallback(() => ({ w: ORB, h: ORB }), []),
    onTap: useCallback(() => setOpen(true), []),
  });
  const orbKey = (e: KeyboardEvent) => {
    if (!orb) return;
    const d = arrow(e); if (!d) return;
    e.preventDefault(); move(clampPos({ x: orb.x + d.x, y: orb.y + d.y }, { w: ORB, h: ORB })); setPanel(null);
  };

  useEffect(() => { if (request) setOpen(true); }, [request]);

  if (!orb) return null;
  const size = panelSize();
  const pp = panel ?? clampPos({ x: orb.x + ORB - size.w, y: orb.y + ORB - size.h }, size);

  return (
    <>
      {!open && (
        <button type="button" aria-label={`Open ${title}. Drag to move.`} {...orbDrag} onKeyDown={orbKey}
          style={{ transform: `translate(${orb.x}px, ${orb.y}px)`, touchAction: "none" }}
          className="df-glass fixed left-0 top-0 z-40 grid size-[60px] cursor-grab place-items-center rounded-full transition-shadow hover:shadow-pop active:cursor-grabbing print:hidden">
          <span aria-hidden className="absolute inset-1 rounded-full" style={{ background: orbGradient, animation: "df-pulse 2.4s ease-out infinite" }} />
          <Icon name="spark" size={26} className="df-float relative text-primary-fg" />
        </button>
      )}
      {(open || opened) && (
        <Panel shown={open} title={title} note={note} greeting={greeting} intro={intro} quickStarts={quickStarts} respond={respond} loadHistory={loadHistory} placeholder={placeholder} request={request}
          pos={pp} setPos={setPanel} size={size}
          onClose={() => { move(clampPos({ x: pp.x + size.w - ORB, y: pp.y + size.h - ORB }, { w: ORB, h: ORB })); setPanel(null); setOpen(false); }} />
      )}
    </>
  );
}


function arrow(e: KeyboardEvent): Pos | null {
  const step = e.shiftKey ? 64 : 20;
  const d: Record<string, Pos> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
  return d[e.key] ?? null;
}

function Panel({ shown, title, note, greeting, intro, quickStarts, respond, loadHistory, placeholder, request, pos, setPos, size, onClose }: {
  shown: boolean; title: string; note: string; greeting: ReactNode; intro?: string; quickStarts: AssistantQuickStart[]; respond: AssistantRespond; loadHistory?: AssistantHistory; placeholder: string;
  request?: { id: number; text: string; quiet?: boolean } | null;
  pos: Pos; setPos: (p: Pos) => void; size: { w: number; h: number }; onClose: () => void;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const nextId = useRef(1);
  const scroller = useRef<HTMLDivElement>(null);
  const quick = useDragScroll<HTMLDivElement>();
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = turns.some((t) => t.blocks === null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => { if (shown && !request?.quiet) inputRef.current?.focus(); }, [shown]);
  useEffect(() => {
    let stale = false;
    loadHistory?.().then((past) => {
      if (stale || past.length === 0) return;
      setTurns((now) => (now.length > 0 ? now : past.map((p) => ({ id: nextId.current++, ask: p.ask, blocks: p.blocks }))));
    }).catch(() => { /* no history: start fresh */ });
    return () => { stale = true; };
    // Load once when the panel opens; a new loadHistory function must not reload it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { const el = scroller.current; if (el) el.scrollTo?.({ top: el.scrollHeight, behavior: "smooth" }); }, [turns]);

  async function ask(text: string) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const id = nextId.current++;
    setDraft("");
    setTurns((t) => [...t, { id, ask: prompt, blocks: null }]);
    const controller = new AbortController();
    stop.current = controller;
    const onText = (partial: string) => setTurns((t) => t.map((x) => (x.id === id && x.blocks === null ? { ...x, partial } : x)));
    const reply = await Promise.resolve()
      .then(() => respond(prompt, { signal: controller.signal, onText }))
      .catch((): AssistantReply => ({ blocks: [{ type: "text", text: tr("Something went wrong. Please try again.") }] }));
    setTurns((t) => t.map((x) => (x.id === id ? { ...x, blocks: reply.blocks, understood: reply.understood, partial: undefined } : x)));
  }

  const asked = useRef<number | null>(null);
  useEffect(() => {
    if (request?.text && asked.current !== request.id) { asked.current = request.id; void ask(request.text); }
  }, [request]);

  function act(turnId: number, a: AssistantAction) {
    const out = a.onSelect();
    if (out) setTurns((t) => t.map((x) => (x.id === turnId ? { ...x, blocks: [...(x.blocks ?? []), ...out] } : x)));
  }

  const drag = useDrag({ get: () => pos, set: setPos, size: () => size });

  return (
    <section hidden={!shown} role="dialog" aria-label={title} aria-modal="false" onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}
      style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, width: size.w, height: size.h }}
      className={cx("df-glass df-pop fixed left-0 top-0 z-40 flex-col overflow-hidden rounded-[calc(var(--df-radius-lg)+6px)] print:hidden", shown ? "flex" : "hidden")}>
      <span aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: "radial-gradient(120% 60% at 0% 0%, color-mix(in srgb, var(--df-primary) 22%, transparent), transparent 60%), radial-gradient(90% 50% at 100% 100%, color-mix(in srgb, var(--df-secondary) 22%, transparent), transparent 60%)" }} />

      <header {...drag} style={{ touchAction: "none" }} className="relative flex cursor-grab items-center gap-3 border-b border-[var(--df-glass-line)] px-4 py-3 active:cursor-grabbing">
        <span aria-hidden className="grid size-10 place-items-center rounded-full text-primary-fg" style={{ background: orbGradient }}><Icon name="spark" size={20} /></span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base leading-tight">{title}</h2>
          <p className="truncate text-xs text-muted">{note}</p>
        </div>
        <button type="button" onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => { const d = arrow(e); if (d) { e.preventDefault(); setPos(clampPos({ x: pos.x + d.x, y: pos.y + d.y }, size)); } }}
          aria-label={tr("Move assistant. Use arrow keys, hold Shift for bigger steps.")}
          className="grid size-8 place-items-center rounded-full text-muted hover:bg-fg/8 hover:text-fg cursor-grab"><Icon name="grip" size={18} /></button>
        <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={onClose} aria-label={tr("Minimize assistant")}
          className="grid size-8 place-items-center rounded-full text-muted hover:bg-fg/8 hover:text-fg cursor-pointer"><Icon name="close" size={16} /></button>
      </header>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite" aria-relevant="additions">
        {turns.length === 0 && (
          <div className="df-fade-in">
            <h3 className="text-2xl leading-tight">{greeting}</h3>
            {intro && <p className="mt-2 text-sm">{intro}</p>}
            <p className="mt-1 text-sm text-muted">{tr("Pick a quick start or type your own request.")}</p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {quickStarts.map((q) => (
                <button key={q.prompt} type="button" onClick={() => ask(q.prompt)}
                  className="df-glass-inner group flex flex-col items-start gap-2 rounded-lg p-3 text-left text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:shadow-card active:scale-[.97] cursor-pointer">
                  <span aria-hidden className="grid size-9 place-items-center rounded-full bg-primary/15 text-primary transition group-hover:scale-110"><Icon name={q.icon} size={18} /></span>
                  {q.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <ol className="grid gap-4">
          {turns.map((t) => (
            <li key={t.id} className="df-pop grid gap-2.5">
              <div className="justify-self-end max-w-[85%] rounded-lg rounded-br-sm bg-primary px-4 py-3 text-primary-fg shadow-[0_10px_22px_-12px_var(--df-primary)]">
                <p className="text-sm">{t.ask}</p>
                {!!t.understood?.length && (
                  <p className="mt-2 flex flex-wrap gap-1.5" aria-label={tr("Understood as")}>
                    {t.understood.map((c) => <span key={c} className="rounded-full bg-black/20 px-2 py-0.5 text-xs">{c}</span>)}
                  </p>
                )}
              </div>
              {t.blocks === null ? (
                t.partial ? (
                  <p className="df-glass-inner max-w-[92%] rounded-lg rounded-bl-sm px-4 py-3 text-sm" aria-busy="true">{t.partial}<span aria-hidden className="ml-1 inline-block size-2 rounded-full bg-primary align-middle" style={{ animation: "df-dot 1s infinite" }} /></p>
                ) : (
                  <p className="df-glass-inner flex w-fit gap-1.5 rounded-full px-4 py-3" aria-label={tr("Thinking")}>
                    {[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-primary" style={{ animation: `df-dot 1s ${i * 0.15}s infinite` }} />)}
                  </p>
                )
              ) : t.blocks.map((b, i) => <BlockView key={i} block={b} onAsk={ask} onAct={(a) => act(t.id, a)} />)}
            </li>
          ))}
        </ol>
      </div>

      <footer className="relative border-t border-[var(--df-glass-line)] p-3">
        {turns.length > 0 && (
          <div ref={quick.ref} {...quick.props} className={cx("no-scrollbar mb-2 flex gap-2 overflow-x-auto", quick.dragging ? "cursor-grabbing select-none" : "cursor-grab")} role="group" aria-label={tr("Quick requests")}>
            {quickStarts.slice(0, 4).map((q) => (
              <button key={q.prompt} type="button" onClick={() => ask(q.prompt)}
                className="df-glass-inner inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition hover:-translate-y-0.5 hover:text-primary cursor-pointer">
                <Icon name={q.icon} size={14} />{q.label}
              </button>
            ))}
          </div>
        )}
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(draft); }} className="flex items-center gap-2">
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label={tr("Ask the assistant")} placeholder={placeholder}
            className="df-glass-inner h-11 min-w-0 flex-1 rounded-full px-4 text-sm placeholder:text-muted focus:border-primary" />
          {busy
            ? <Button type="button" size="icon" variant="outline" aria-label={tr("Stop")} onClick={() => stop.current?.abort()}><Icon name="close" size={18} /></Button>
            : <Button type="submit" size="icon" aria-label={tr("Send")} disabled={!draft.trim()}><Icon name="send" size={18} /></Button>}
        </form>
      </footer>
    </section>
  );
}

function BlockView({ block, onAsk, onAct }: { block: AssistantBlock; onAsk: (p: string) => void; onAct: (a: AssistantAction) => void }) {
  switch (block.type) {
    case "custom":
      return <>{block.node}</>;
    case "text":
      return <p className="df-glass-inner max-w-[92%] rounded-lg rounded-bl-sm px-4 py-3 text-sm">{block.text}</p>;
    case "items":
      return (
        <div className="grid gap-2">
          {block.title && <h3 className="px-1 font-sans text-xs font-medium uppercase tracking-wide text-muted">{block.title}</h3>}
          {block.items.map((i) => (
            <div key={i.id} className="df-glass-inner flex items-center gap-3 rounded-lg p-2.5">
              {i.art}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{i.title}</p>
                {i.detail && <p className="line-clamp-2 text-xs text-muted">{i.detail}</p>}
                {i.meta && <p className="text-xs font-semibold text-primary">{i.meta}</p>}
              </div>
              {i.action && <Button size="sm" onClick={() => onAct(i.action!)}>{i.action.label}</Button>}
            </div>
          ))}
        </div>
      );
    case "summary":
      return (
        <div className="df-glass-inner grid gap-2 rounded-lg p-3 text-sm">
          <h3 className="text-sm">{block.title}</h3>
          <dl className="grid gap-1">
            {block.rows.map(([k, v], i) => <div key={i} className="flex justify-between gap-3 text-muted"><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>)}
            {block.total && <div className="mt-1 flex justify-between gap-3 border-t border-[var(--df-glass-line)] pt-2 font-semibold"><dt>{block.total[0]}</dt><dd className="tabular-nums">{block.total[1]}</dd></div>}
          </dl>
          {block.note && <p className="text-xs text-muted">{block.note}</p>}
          {block.actions && <div className="flex flex-wrap gap-2">{block.actions.map((a) => <Button key={a.label} size="sm" variant={a.primary ? "primary" : "outline"} onClick={() => onAct(a)}>{a.label}</Button>)}</div>}
        </div>
      );
    case "steps":
      return (
        <div className="df-glass-inner grid gap-3 rounded-lg p-3">
          <h3 className="text-sm">{block.title}</h3>
          <ol className="flex gap-1" aria-label={block.title}>
            {block.steps.map((s, i) => (
              <li key={s} aria-current={i === block.current ? "step" : undefined} className="grid flex-1 content-start gap-1 text-center">
                <span className={cx("h-1.5 rounded-full transition", i <= block.current ? "bg-primary" : "bg-fg/15")} />
                <span className={cx("text-[0.65rem]", i === block.current ? "font-semibold" : "text-muted")}>{s}</span>
              </li>
            ))}
          </ol>
          <Badge tone="primary" className="w-fit">{block.steps[block.current]}</Badge>
        </div>
      );
    case "options":
      return (
        <div className="df-glass-inner grid gap-2 rounded-lg p-3">
          <h3 className="text-sm">{block.title}</h3>
          <div className="grid grid-cols-2 gap-2">
            {block.options.map((o) => (
              <button key={o.label} type="button" onClick={() => onAsk(o.prompt)} className="rounded-md border border-line bg-surface/60 px-3 py-2 text-left text-sm font-medium transition hover:border-primary hover:text-primary cursor-pointer">{o.label}</button>
            ))}
          </div>
        </div>
      );
    case "form":
      return <FormBlock block={block} onAsk={onAsk} />;
  }
}

function FormBlock({ block, onAsk }: { block: Extract<AssistantBlock, { type: "form" }>; onAsk: (p: string) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const complete = block.fields.every((f) => values[f.id]?.trim());
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (complete) onAsk(block.toPrompt(values)); }} className="df-glass-inner grid gap-2 rounded-lg p-3">
      <h3 className="text-sm">{block.title}</h3>
      {block.fields.map((f) => (
        <label key={f.id} className="grid gap-1 text-xs font-medium">
          {f.label}
          <input value={values[f.id] ?? ""} inputMode={f.numeric ? "numeric" : undefined} placeholder={f.placeholder}
            onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
            className="h-9 rounded-md border border-line bg-surface/70 px-3 text-sm font-normal focus:border-primary" />
        </label>
      ))}
      <Button size="sm" type="submit" disabled={!complete}>{block.submit}</Button>
    </form>
  );
}
