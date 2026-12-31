import { useEffect, useRef, useState } from "react";
import { cartLines, cartTotals, dish, exchange, EXCHANGES, taka, type Cart } from "../demo";
import { calm } from "../motion";
import { DemoTag, DishPic, Icon, cx } from "../ui";

type Entry = { id: number; from: "guest" | "assistant"; text: string; show?: string[] };
type Stage = "chat" | "review" | "sent";

/**
 * A prepared conversation with the AI dining assistant, using the sample menu. The visitor picks the questions; nothing is
 * sent anywhere. Dishes go into the cart only when asked for, as in the real assistant.
 */
export function AiDemo({ summary = false }: { summary?: boolean }) {
  const [log, setLog] = useState<Entry[]>([{ id: 0, from: "assistant", text: "Hello! I can help you choose from this menu. What are you in the mood for?" }]);
  const [next, setNext] = useState(["spicy", "veg", "ingredients"]);
  const [cart, setCart] = useState<Cart>({});
  const [typing, setTyping] = useState(false);
  const [stage, setStage] = useState<Stage>("chat");
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const seq = useRef(1);
  const lines = cartLines(cart);
  const totals = cartTotals(cart);
  const count = lines.reduce((n, l) => n + l.qty, 0);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: calm() ? "auto" : "smooth" }); }, [log, typing]);

  const say = (from: Entry["from"], text: string, show?: string[]) => setLog((l) => [...l, { id: seq.current++, from, text, show }]);
  const put = (more: Cart) => setCart((c) => Object.entries(more).reduce((all, [k, n]) => ({ ...all, [k]: (all[k] ?? 0) + n }), c));
  function answer(text: string, then?: () => void, show?: string[]) {
    setTyping(true);
    timer.current = setTimeout(() => { setTyping(false); say("assistant", text, show); then?.(); }, calm() ? 0 : 950);
  }
  function ask(id: string) {
    if (typing) return;
    const e = exchange(id);
    say("guest", e.ask);
    answer(e.reply, () => { if (e.add) put(e.add); setNext(e.next); }, e.show);
  }
  function add(slug: string) {
    if (typing) return;
    put({ [slug]: 1 });
    say("assistant", `${dish(slug).name} is in your cart. Anything else?`);
  }
  function restart() {
    setLog([{ id: seq.current++, from: "assistant", text: "Hello again! What would you like to try this time?" }]);
    setCart({}); setNext(["spicy", "veg", "ingredients"]); setStage("chat");
  }

  const order = (
    <div className="grid gap-3 text-sm">
      {lines.map((l) => (
        <div key={l.dish.slug} className="pop flex items-center gap-3">
          <DishPic slug={l.dish.slug} className="size-12 rounded-xl" />
          <span className="min-w-0 flex-1"><b className="block truncate">{l.dish.name}</b><span className="text-ivory/65">{taka(l.dish.price * l.qty)}</span></span>
          <span className="flex items-center gap-1 rounded-full bg-coal-2 p-1">
            <button type="button" aria-label={`One less ${l.dish.name}`} onClick={() => setCart({ ...cart, [l.dish.slug]: l.qty - 1 })} className="grid size-9 place-items-center rounded-full hover:bg-ink"><Icon name="minus" size={14} /></button>
            <span key={l.qty} className="pop w-5 text-center font-semibold tabular-nums">{l.qty}</span>
            <button type="button" aria-label={`One more ${l.dish.name}`} onClick={() => put({ [l.dish.slug]: 1 })} className="grid size-9 place-items-center rounded-full hover:bg-ink"><Icon name="plus" size={14} /></button>
          </span>
        </div>
      ))}
      <dl className="grid gap-1.5 border-t border-coal-2 pt-3 text-ivory/70">
        <div className="flex justify-between"><dt>Food</dt><dd>{taka(totals.subtotal)}</dd></div>
        {totals.charges.map((c) => <div key={c.name} className="flex justify-between"><dt>{c.name} {c.rate_bps / 100}%</dt><dd>{taka(c.amount)}</dd></div>)}
        <div className="flex justify-between text-base font-semibold text-ivory"><dt>Total</dt><dd>{taka(totals.total)}</dd></div>
      </dl>
    </div>
  );

  return (
    <div className={cx("grid items-stretch gap-5", summary && "lg:grid-cols-[1.35fr_1fr]")}>
      <div className="ring-live flex h-[37rem] flex-col rounded-[1.75rem] border border-coal-2 bg-coal text-ivory shadow-2xl">
        <div className="flex items-center gap-3 border-b border-coal-2 px-5 py-4">
          <span className="grid size-10 place-items-center rounded-full bg-ember text-ink"><Icon name="spark" /></span>
          <div className="flex-1"><p className="font-semibold">AI dining assistant</p><p className="text-xs text-amber">Sample menu, table 8</p></div>
          <DemoTag dark>Demonstration</DemoTag>
        </div>

        {stage === "chat" && (
          <>
            <div ref={box} role="log" aria-live="polite" aria-label="Demo conversation" tabIndex={0} className="no-bar flex flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-5 text-[0.95rem]">
              {log.map((m) => (
                <div key={m.id} className={cx("swap max-w-[88%]", m.from === "guest" ? "self-end" : "self-start")}>
                  <p className={cx("w-fit rounded-2xl px-4 py-2.5 leading-relaxed", m.from === "guest" ? "ml-auto rounded-br-sm bg-ember font-medium text-ink" : "rounded-bl-sm bg-coal-2")}>{m.text}</p>
                  {!!m.show?.length && (
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      {m.show.map((slug, i) => (
                        <div key={slug} className="pop group overflow-hidden rounded-2xl bg-coal-2" style={{ "--delay": `${180 + i * 140}ms` } as React.CSSProperties}>
                          <div className="overflow-hidden"><DishPic slug={slug} className="h-24 w-full transition-transform duration-700 group-hover:scale-105" /></div>
                          <div className="flex items-center justify-between gap-2 p-3"><span className="min-w-0"><b className="block text-sm leading-tight">{dish(slug).name}</b><span className="text-xs text-ivory/65">{taka(dish(slug).price)}</span></span>
                            <button type="button" onClick={() => add(slug)} aria-label={`Add ${dish(slug).name} to the demo cart`} className="min-h-9 shrink-0 rounded-full bg-ivory px-3 text-xs font-semibold text-ink transition hover:bg-amber active:scale-95">{cart[slug] ? "Add another" : "Add"}</button></div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {typing && <p className="swap flex w-fit gap-1.5 rounded-2xl rounded-bl-sm bg-coal-2 px-4 py-3.5" role="status" aria-label="The assistant is typing">{[0, 1, 2].map((n) => <span key={n} className="dot size-2 rounded-full bg-amber" style={{ animationDelay: `${n * 0.15}s` }} />)}</p>}
            </div>
            <div className="border-t border-coal-2 p-4">
              <p className="mb-2 text-xs text-ivory/65">Pick a question to ask</p>
              <div className="flex flex-wrap gap-2">
                {next.map((id) => <button key={id} type="button" disabled={typing} onClick={() => ask(id)} className="pop min-h-10 rounded-full border border-[#55534d] px-4 text-left text-sm transition hover:border-ember hover:bg-ember hover:text-ink disabled:opacity-50">{EXCHANGES.find((e) => e.id === id)?.ask}</button>)}
              </div>
              {count > 0 && <div className={cx("mt-3", summary && "lg:hidden")}><button type="button" onClick={() => setStage("review")} className="btn btn-primary w-full"><Icon name="cart" size={18} />Review order ({count})</button></div>}
            </div>
          </>
        )}
        {stage === "review" && (
          <div className="swap flex min-h-0 flex-1 flex-col gap-4 p-5">
            <h3 className="text-xl font-bold">Review your order</h3>
            <div className="no-bar min-h-0 flex-1 overflow-y-auto">{count ? order : <p className="text-ivory/70">The cart is empty.</p>}</div>
            <p className="text-sm text-ivory/70">In the restaurant, the guest checks the cart, adds a name and mobile number, and sends the order. Paying comes after the food is served.</p>
            <div className="flex flex-wrap gap-3"><button type="button" onClick={() => setStage("chat")} className="btn btn-ghost flex-1">Back to chat</button><button type="button" disabled={!count} onClick={() => setStage("sent")} className="btn btn-primary flex-1">Confirm demo order</button></div>
          </div>
        )}
        {stage === "sent" && (
          <div className="swap grid flex-1 place-content-center justify-items-center gap-4 p-8 text-center" role="status">
            <span className="pop grid size-20 place-items-center rounded-full bg-olive"><Icon name="check" size={38} /></span>
            <h3 className="text-2xl font-bold">That is the whole order</h3>
            <p className="max-w-xs text-ivory/75">In a real restaurant it would now be on the order board for table 8. This was a demonstration, so nothing was sent.</p>
            <button type="button" onClick={restart} className="btn btn-light"><Icon name="retry" size={18} />Start again</button>
          </div>
        )}
      </div>

      {summary && (
        <aside aria-label="Demo cart" className="hidden flex-col rounded-[1.75rem] border border-coal-2 bg-coal/70 p-6 text-ivory lg:flex">
          <p className="mb-5 flex items-center gap-2 font-display text-lg font-bold"><Icon name="cart" />Order summary</p>
          <div className="no-bar max-h-[24rem] flex-1 overflow-y-auto">
            {count ? order : <div className="grid h-full place-content-center justify-items-center gap-3 text-center text-sm text-ivory/65"><Icon name="fork" size={34} className="text-amber" />Dishes appear here as you add them.</div>}
          </div>
          <button type="button" disabled={!count || stage !== "chat"} onClick={() => setStage("review")} className="btn btn-primary mt-5 w-full">Review order</button>
        </aside>
      )}
    </div>
  );
}
