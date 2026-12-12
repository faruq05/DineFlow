import { Badge, cx } from "@dineflow/ui";
import { formatMoney, type MenuItem } from "@dineflow/mocks";
import { FoodVisual } from "./FoodVisual";
import { useCart } from "./cart";

export function MenuCard({ item, onOpen, onQuickAdd }: { item: MenuItem; onOpen: () => void; onQuickAdd: () => void }) {
  const { favorites, toggleFavorite } = useCart();
  const fav = favorites.has(item.id);
  return (
    <article className={cx("group relative flex flex-col rounded-lg border border-line bg-surface/80 p-2.5 shadow-card backdrop-blur transition duration-200", item.available && "hover:-translate-y-1 hover:shadow-pop")}>
      <button type="button" onClick={onOpen} disabled={!item.available} aria-label={`${item.name}, ${formatMoney(item.price)}${item.available ? "" : ", sold out"}`}
        className="text-left disabled:cursor-not-allowed cursor-pointer">
        <FoodVisual item={item} className={cx("aspect-[4/3] w-full", !item.available && "grayscale opacity-60")} />
        <h3 className="mt-3 line-clamp-1 text-base">{item.name}</h3>
        <p className="line-clamp-2 min-h-[2.6em] text-xs text-muted">{item.description}</p>
      </button>
      <div className="mt-2 flex items-center gap-1.5">
        {!item.available && <Badge tone="danger">Sold out</Badge>}
        {item.tags.includes("spicy") && <Badge tone="warning">Spicy</Badge>}
        {item.tags.includes("vegetarian") && <Badge tone="success">Veg</Badge>}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-base font-semibold tabular-nums">{formatMoney(item.price)}</span>
        <button type="button" onClick={onQuickAdd} disabled={!item.available} aria-label={`Add ${item.name}`}
          className="grid size-9 place-items-center rounded-full bg-primary text-lg text-primary-fg shadow-[0_8px_16px_-8px_var(--df-primary)] transition hover:scale-110 active:scale-90 disabled:opacity-40 disabled:pointer-events-none cursor-pointer">+</button>
      </div>
      <button type="button" aria-pressed={fav} aria-label={fav ? `Remove ${item.name} from favorites` : `Save ${item.name} to favorites`} onClick={() => toggleFavorite(item.id)}
        className="df-glass absolute right-4 top-4 grid size-8 place-items-center rounded-full text-sm transition hover:scale-110 active:scale-90 cursor-pointer">
        <span className={fav ? "text-danger" : "text-muted"}>{fav ? "♥" : "♡"}</span>
      </button>
    </article>
  );
}
