import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AssistantAction, AssistantBlock, AssistantRespond } from "./assistantTypes";
import { Button } from "./Button";
import { cx } from "./cx";
import { Icon } from "./Icon";
import { useDraggable } from "./useDraggable";

interface Turn { id: number; ask: string; blocks: AssistantBlock[] | null }

const ORB = 60;
const panelSize = () => ({ w: Math.min(384, window.innerWidth - 16), h: Math.min(576, Math.round(window.innerHeight * 0.8)) });

/** Floating, draggable glass assistant. Each request becomes its own panel of structured results. */
export function Assistant({ title, greeting, note, suggestions, respond, open, onOpenChange, storageKey = "dineflow.assistant" }: {
  title: string; greeting: string; note: string; suggestions: string[]; respond: AssistantRespond;
  open: boolean; onOpenChange: (v: boolean) => void; storageKey?: string;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const nextId = useRef(1);
  const scroller = useRef<HTMLDivElement>(null);
  const orbRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const orb = useDraggable(`${storageKey}.orb`, () => ({ w: ORB, h: ORB }), (v) => ({ x: v.w - ORB - 16, y: v.h - ORB - 110 }));
  const panel = useDraggable(`${storageKey}.panel`, panelSize, (v) => ({ x: v.w - 404, y: v.h }));
  const busy = turns.some((t) => t.blocks === null);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  // Scroll the newest request to the top of the panel.
  useEffect(() => {
    const el = scroller.current;
    const last = el?.querySelector<HTMLElement>("[data-turn]:last-of-type");
    if (el && last) el.scrollTo({ top: last.offsetTop - 8, behavior: "smooth" });
  }, [turns, open]);

  async function ask(text: string) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const id = nextId.current++;
    setDraft("");
    setTurns((t) => [...t, { id, ask: prompt, blocks: null }]);
    const [blocks] = await Promise.all([
      Promise.resolve().then(() => respond(prompt)).catch((): AssistantBlock[] => [{ type: "text", text: "Something went wrong. Please try again." }]),
      new Promise((r) => setTimeout(r, 450)),
    ]);
    setTurns((t) => t.map((x) => (x.id === id ? { ...x, blocks } : x)));
  }

  function act(turnId: number, a: AssistantAction) {
    const out = a.onSelect();
    if (out) setTurns((t) => t.map((x) => (x.id === turnId ? { ...x, blocks: [...(x.blocks ?? []), ...out] } : x)));
  }

  function close() {
    onOpenChange(false);
    requestAnimationFrame(() => orbRef.current?.focus());
  }

  if (!open) {
    return (
      <button ref={orbRef} aria-label={`Open ${title}. Drag to move.`}
        onPointerDown={orb.onPointerDown} onKeyDown={orb.onKeyDown}
        onClick={(e) => { if (e.detail === 0 || !orb.wasDragged()) onOpenChange(true); }}
        style={{ left: orb.pos.x, top: orb.pos.y, width: ORB, height: ORB }}
        className="df-orb df-pop fixed z-40 grid touch-none place-items-center rounded-full text-primary-fg cursor-grab active:cursor-grabbing">
        <Icon name="spark" size={26} />
      </button>
    );
  }

  const size = panelSize();
  return (
    <section role="dialog" aria-label={title} onKeyDown={(e) => { if (e.key === "Escape") close(); }}
      style={{ left: panel.pos.x, top: panel.pos.y, width: size.w, height: size.h }}
      className="df-glass df-pop fixed z-40 flex flex-col overflow-hidden rounded-lg">
      <header className="flex items-center gap-2 px-4 py-3">
        <div role="button" tabIndex={0} aria-label="Move assistant (drag, or use arrow keys)"
          onPointerDown={panel.onPointerDown} onKeyDown={panel.onKeyDown}
          className="flex flex-1 touch-none select-none items-center gap-3 rounded-md cursor-grab active:cursor-grabbing">
          <span className="df-orb grid size-9 place-items-center rounded-full text-primary-fg"><Icon name="spark" size={18} /></span>
          <span className="flex-1">
            <span className="block font-semibold leading-tight">{title}</span>
            <span className="block text-xs text-muted">{note}</span>
          </span>
          <Icon name="grip" className="text-muted" />
        </div>
        <button onClick={close} aria-label="Close assistant" className="grid size-8 place-items-center rounded-full hover:bg-surface/70 cursor-pointer"><Icon name="close" size={16} /></button>
      </header>

      <div ref={scroller} aria-live="polite" className="relative min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-3">
        {turns.length === 0 && (
          <div className="grid gap-4 px-2 py-6 text-center">
            <span className="df-orb df-float mx-auto grid size-20 place-items-center rounded-full text-primary-fg"><Icon name="spark" size={36} /></span>
            <p className="font-display text-xl leading-snug">{greeting}</p>
          </div>
        )}
        {turns.map((t) => (
          <article key={t.id} data-turn className="df-rise grid gap-2">
            <p className="df-card-glass ml-auto max-w-[85%] rounded-lg rounded-br-sm px-3 py-2 text-sm font-semibold">{t.ask}</p>
            {t.blocks === null
              ? <p className="df-card-glass flex w-fit gap-1 rounded-lg px-4 py-3" aria-label="Thinking"><i className="df-dot" /><i className="df-dot" /><i className="df-dot" /></p>
              : t.blocks.map((b, i) => <Block key={i} block={b} onAsk={ask} onAct={(a) => act(t.id, a)} />)}
          </article>
        ))}
      </div>

      <div className="grid gap-2 p-3">
        <div className="flex gap-2 overflow-x-auto py-0.5 no-scrollbar" role="group" aria-label="Suggestions">
          {suggestions.map((s) => (
            <button key={s} onClick={() => ask(s)} className="df-card-glass h-8 shrink-0 rounded-full px-3 text-xs font-semibold transition hover:-translate-y-0.5 hover:text-primary cursor-pointer">{s}</button>
          ))}
        </div>
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(draft); }} className="df-card-glass flex items-center gap-2 rounded-full p-1 pl-4 focus-within:border-primary">
          <input ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="Ask the assistant" placeholder="Ask anything…" className="h-9 min-w-0 flex-1 bg-transparent text-sm placeholder:text-muted focus-visible:outline-none" />
          <button type="submit" aria-label="Send" disabled={!draft.trim() || busy} className="df-orb grid size-9 shrink-0 place-items-center rounded-full text-primary-fg disabled:opacity-50 cursor-pointer"><Icon name="send" size={16} /></button>
        </form>
      </div>
    </section>
  );
}

function Block({ block, onAsk, onAct }: { block: AssistantBlock; onAsk: (p: string) => void; onAct: (a: AssistantAction) => void }) {
  if (block.type === "text") return <p className="df-card-glass max-w-[92%] rounded-lg rounded-bl-sm px-3 py-2 text-sm">{block.text}</p>;

  if (block.type === "items") {
    return (
      <div className="grid gap-2">
        {block.title && <h3 className="px-1 text-xs uppercase tracking-wide text-muted">{block.title}</h3>}
        {block.items.map((i) => (
          <div key={i.id} className="df-card-glass flex items-center gap-3 rounded-lg p-2.5">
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
  }

  if (block.type === "summary") {
    return (
      <div className="df-card-glass grid gap-2 rounded-lg p-3 text-sm">
        <h3 className="text-sm">{block.title}</h3>
        <dl className="grid gap-1">
          {block.rows.map(([k, v], i) => <div key={i} className="flex justify-between gap-3 text-muted"><dt>{k}</dt><dd className="tabular-nums">{v}</dd></div>)}
          {block.total && <div className="mt-1 flex justify-between gap-3 border-t border-line pt-2 font-semibold"><dt>{block.total[0]}</dt><dd className="tabular-nums">{block.total[1]}</dd></div>}
        </dl>
        {block.note && <p className="text-xs text-muted">{block.note}</p>}
        {block.actions && (
          <div className="flex flex-wrap gap-2">
            {block.actions.map((a) => <Button key={a.label} size="sm" variant={a.primary ? "primary" : "secondary"} onClick={() => onAct(a)}>{a.label}</Button>)}
          </div>
        )}
      </div>
    );
  }

  if (block.type === "steps") {
    return (
      <div className="df-card-glass grid gap-3 rounded-lg p-3">
        <h3 className="text-sm">{block.title}</h3>
        <ol className="flex gap-1">
          {block.steps.map((s, i) => (
            <li key={s} aria-current={i === block.current ? "step" : undefined} className="grid flex-1 content-start gap-1 text-center">
              <span className={cx("h-1.5 rounded-full transition", i <= block.current ? "bg-primary" : "bg-line")} />
              <span className={cx("text-[0.65rem]", i === block.current ? "font-semibold" : "text-muted")}>{s}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (block.type === "options") {
    return (
      <div className="df-card-glass grid gap-2 rounded-lg p-3">
        <h3 className="text-sm">{block.title}</h3>
        <div className="grid grid-cols-2 gap-2">
          {block.options.map((o) => (
            <button key={o.label} onClick={() => onAsk(o.prompt)} className="rounded-md border border-line bg-surface/60 px-3 py-2 text-left text-sm font-medium transition hover:border-primary hover:text-primary cursor-pointer">{o.label}</button>
          ))}
        </div>
      </div>
    );
  }

  return <FormBlock block={block} onAsk={onAsk} />;
}

function FormBlock({ block, onAsk }: { block: Extract<AssistantBlock, { type: "form" }>; onAsk: (p: string) => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const complete = block.fields.every((f) => values[f.id]?.trim());
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (complete) onAsk(block.toPrompt(values)); }} className="df-card-glass grid gap-2 rounded-lg p-3">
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
