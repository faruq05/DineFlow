import { tr } from "@dineflow/i18n";
import { formatMoney, restaurant } from "@dineflow/mocks";
import { Badge, Button, Icon, Photo, Quantity, cx, scene, useToast } from "@dineflow/ui";
import { useCart } from "../cart";
import { useMenu } from "../data";
import { FoodVisual } from "../FoodVisual";
import { BillRows, BottomBar, TopBar, useTableLabel } from "../parts";

/** Screen 4: the table's shared cart. */
export function CartScreen({ onBack, onCheckout, onAdd }: { onBack: () => void; onCheckout: () => void; onAdd: (id: string) => void }) {
  const cart = useCart();
  const { menu } = useMenu();
  const table = useTableLabel();
  const toast = useToast();
  const inCart = new Set(cart.lines.map((l) => l.item.id));
  const extras = menu.filter((m) => m.available && !inCart.has(m.id) && ["Drinks", "Starters", "Desserts"].includes(m.category)).slice(0, 4);
  const blocked = cart.lines.some((l) => !l.available);

  async function share() {
    const data = { title: restaurant.name, text: tr("Join our table at {0}", restaurant.name), url: window.location.href.split("#")[0]! };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(data.url); toast(tr("Table link copied")); }
    } catch { /* share sheet closed */ }
  }

  return (
    <div className="pb-32 lg:pb-10">
      <TopBar title={cart.shared ? tr("Shared table cart") : tr("Your basket")} subtitle={table} onBack={onBack}
        action={cart.shared && (
          <button type="button" aria-label={tr("Share the table link")} onClick={share} className="grid size-11 cursor-pointer place-items-center rounded-full border border-line bg-surface"><Icon name="share" /></button>
        )} />
      <main className="mx-auto grid max-w-6xl gap-4 px-4 py-4 lg:grid-cols-[1fr_24rem] lg:items-start lg:gap-8 lg:px-8 lg:py-6">
        <div className="grid gap-4">
          {cart.shared && (
            <div className="flex items-center gap-3 rounded-lg bg-secondary/15 p-4">
              <Icon name="users" className="text-secondary" />
              <p className="flex-1 text-sm"><b>{cart.diners} {cart.diners === 1 ? tr("diner") : tr("diners")}{" "}{tr("ordering")}</b><br /><span className="text-muted">{tr("Everyone at this table sees the same basket.")}</span></p>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary"><span className="size-2 animate-pulse rounded-full bg-secondary" />{tr("Live")}</span>
            </div>
          )}

          {cart.lines.length === 0 && (
            <div className="df-card grid justify-items-center gap-4 overflow-hidden pb-10 text-center">
              <Photo src={scene("feast")} className="h-56 w-full" />
              <h2 className="text-xl">{tr("The basket is empty")}</h2>
              <p className="max-w-xs px-4 text-sm text-muted">{tr("Pick a few dishes to share. Everyone at the table can add their own.")}</p>
              <Button size="lg" onClick={onBack}>{tr("Browse the menu")}</Button>
            </div>
          )}

          <ul className="grid gap-3">
            {cart.lines.map((l) => (
              <li key={l.key} className="df-card flex gap-3 p-3">
                <FoodVisual item={l.item} size="sm" className="size-20 shrink-0 rounded-lg sm:size-24" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium leading-snug">{l.item.name}</p>
                    <span className="df-price shrink-0">{formatMoney(l.unit * l.qty)}</span>
                  </div>
                  {l.labels.length > 0 && <p className="text-xs text-muted">{l.labels.join(", ")}</p>}
                  {l.note && <p className="text-xs text-muted">“{l.note}”</p>}
                  {!l.available && <p role="alert" className="text-xs font-medium text-danger">{tr("No longer available. Please remove it.")}</p>}
                  {cart.shared && <div className="mt-1"><Badge tone={l.mine ? "primary" : "neutral"}>{tr("Added by")}{" "}{l.mine ? tr("you") : l.by || tr("a tablemate")}</Badge></div>}
                  <div className="mt-2 flex items-center justify-end gap-2">
                    <div className="flex items-center gap-2">
                      <button type="button" aria-label={tr("Remove {0}", l.item.name)} onClick={() => cart.setQty(l.key, 0)} className="grid size-8 cursor-pointer place-items-center rounded-full text-muted hover:text-danger"><Icon name="trash" size={16} /></button>
                      <Quantity label={l.item.name} value={l.qty} onChange={(n) => cart.setQty(l.key, n)} />
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {extras.length > 0 && cart.lines.length > 0 && (
            <section>
              <h2 className="mb-2 text-lg">{tr("Great for the table")}</h2>
              <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0">
                {extras.map((m) => (
                  <li key={m.id} className="df-card flex w-64 shrink-0 items-center gap-3 p-2.5 md:w-auto">
                    <FoodVisual item={m} size="sm" className="size-16 shrink-0 rounded-md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{m.name}</p>
                      <p className="df-price text-xs text-primary">{formatMoney(m.price)}</p>
                    </div>
                    <Button size="sm" variant="soft" onClick={() => onAdd(m.id)} aria-label={tr("Add {0}", m.name)}>{tr("+ Add")}</Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        {cart.lines.length > 0 && (
          <aside className="df-card sticky top-24 hidden gap-4 p-5 lg:grid">
            <h2 className="text-lg">{tr("Bill summary")}</h2>
            <p className="-mt-2 text-sm text-muted">{table} · {cart.count} {cart.count === 1 ? tr("item") : tr("items")}</p>
            <BillRows totals={cart.totals} format={formatMoney} />
            <Button size="lg" block disabled={blocked} onClick={onCheckout}>{tr("Continue to billing")}</Button>
          </aside>
        )}
      </main>

      {cart.lines.length > 0 && (
        <BottomBar className={cx("lg:hidden")}>
          <div className="min-w-0">
            <p className="text-xs text-muted">{tr("Subtotal ·")}{" "}{cart.count} {cart.count === 1 ? tr("item") : tr("items")}</p>
            <p className="df-price text-lg">{formatMoney(cart.subtotal)}</p>
          </div>
          <Button size="lg" className="flex-1" disabled={blocked} onClick={onCheckout}>{tr("Continue to billing")}</Button>
        </BottomBar>
      )}
    </div>
  );
}
